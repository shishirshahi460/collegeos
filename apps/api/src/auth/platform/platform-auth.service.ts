import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomBytes } from 'crypto';
import { AuditService } from '../../audit/audit.service';
import { SecretBox } from '../../common/security/secret-box';
import { signToken, verifyToken } from '../../common/security/signed-token';
import { base32Encode, otpauthUrl, verifyTotp } from '../../common/security/totp';
import type { AuthContext } from '../../common/types/authed-request';
import type { RequestMeta } from '../../common/types/request-meta';
import type { Env } from '../../config/env';
import { PlatformUsersService } from '../../platform-users/platform-users.service';
import type { PlatformUserDocument } from '../../platform-users/schemas/platform-user.schema';
import { MFA_TOKEN_TTL_MS, PLATFORM_SESSION_TTL_MS } from '../auth.constants';
import { PasswordService } from '../password.service';
import { SessionsService } from '../sessions.service';

interface MfaPayload {
  uid: string;
  purpose: 'setup' | 'verify';
  exp: number;
}

@Injectable()
export class PlatformAuthService {
  private readonly signingKey: string;
  private readonly box: SecretBox;

  constructor(
    config: ConfigService<Env, true>,
    private readonly users: PlatformUsersService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
  ) {
    const secret = config.get('SESSION_SECRET', { infer: true });
    this.signingKey = createHash('sha256').update(`mfa-token:${secret}`).digest('hex');
    this.box = new SecretBox(secret);
  }

  /** Step 1: password thik bhaye MFA token dinchha (session hoina). */
  async login(email: string, password: string, meta: RequestMeta) {
    const invalid = () => new UnauthorizedException('Invalid email or password');
    const user = await this.users.findByEmailWithPassword(email);

    if (!user) {
      await this.passwords.verifyAgainstDummy(password);
      await this.audit.log({ action: 'platform.login.failed', metadata: { reason: 'unknown_email' }, ...meta });
      throw invalid();
    }
    this.assertNotLocked(user);

    const ok = await this.passwords.verify(user.passwordHash, password);
    if (!ok || user.status !== 'active') {
      if (!ok) await this.users.recordLoginFailure(String(user._id));
      await this.audit.log({
        action: 'platform.login.failed',
        actorUserId: String(user._id),
        metadata: { reason: ok ? 'inactive' : 'bad_password' },
        ...meta,
      });
      throw invalid();
    }

    const purpose = user.mfaEnabled ? 'verify' : 'setup';
    return {
      step: user.mfaEnabled ? ('mfa_required' as const) : ('mfa_setup_required' as const),
      mfaToken: this.issue(String(user._id), purpose),
    };
  }

  /** MFA pahilo palta set garne: secret banaucha (abhai enable hudaina). */
  async mfaSetup(mfaToken: string, meta: RequestMeta) {
    const payload = this.open(mfaToken, 'setup');
    const user = await this.users.findById(payload.uid);
    if (!user || user.status !== 'active') throw new UnauthorizedException('Invalid MFA session');
    if (user.mfaEnabled) throw new ConflictException('MFA is already enabled');

    const secret = base32Encode(randomBytes(20));
    await this.users.savePendingMfaSecret(String(user._id), this.box.encrypt(secret));
    await this.audit.log({ action: 'platform.mfa.setup_started', actorUserId: String(user._id), ...meta });
    return { secret, otpauthUrl: otpauthUrl('CollegeOS', user.email, secret) };
  }

  /** Authenticator ko pahilo code milepachhi MFA enable ra login. */
  async mfaEnable(mfaToken: string, code: string, meta: RequestMeta) {
    const payload = this.open(mfaToken, 'setup');
    const user = await this.users.findByIdWithMfa(payload.uid);
    if (!user || user.status !== 'active') throw new UnauthorizedException('Invalid MFA session');
    this.assertNotLocked(user);
    if (user.mfaEnabled) throw new ConflictException('MFA is already enabled');
    if (!user.mfaSecretEnc) throw new BadRequestException('Start MFA setup first');

    const step = verifyTotp(this.box.decrypt(user.mfaSecretEnc), code);
    if (step === null) return this.rejectCode(user, meta);

    await this.users.enableMfa(String(user._id), step);
    await this.audit.log({ action: 'platform.mfa.enabled', actorUserId: String(user._id), ...meta });
    return this.startSession(user, meta);
  }

  /** Step 2: roj ko login ma TOTP code verify. */
  async mfaVerify(mfaToken: string, code: string, meta: RequestMeta) {
    const payload = this.open(mfaToken, 'verify');
    const user = await this.users.findByIdWithMfa(payload.uid);
    if (!user || user.status !== 'active' || !user.mfaEnabled || !user.mfaSecretEnc) {
      throw new UnauthorizedException('Invalid MFA session');
    }
    this.assertNotLocked(user);

    const step = verifyTotp(this.box.decrypt(user.mfaSecretEnc), code);
    // Pahile use bhaisakeko code (replay) pani reject.
    if (step === null || step <= user.mfaLastStep) return this.rejectCode(user, meta);

    await this.users.recordMfaSuccess(String(user._id), step);
    return this.startSession(user, meta);
  }

  async validateSession(token: string): Promise<AuthContext | null> {
    const session = await this.sessions.validate(token, 'platform');
    if (!session) return null;
    const user = await this.users.findById(session.actorId);
    if (!user || user.status !== 'active') return null;
    return { actorType: 'platform', actorId: session.actorId, sessionId: session.sessionId };
  }

  async logout(ctx: AuthContext, meta: RequestMeta): Promise<void> {
    await this.sessions.revoke(ctx.sessionId, 'platform', ctx.actorId);
    await this.audit.log({ action: 'platform.logout', actorUserId: ctx.actorId, ...meta });
  }

  async me(id: string) {
    const user = await this.users.findById(id);
    if (!user) throw new UnauthorizedException('Authentication required');
    return { id: String(user._id), fullName: user.fullName, email: user.email, role: user.role };
  }

  // ---------- helpers ----------
  private async startSession(user: PlatformUserDocument, meta: RequestMeta) {
    const session = await this.sessions.create('platform', String(user._id), PLATFORM_SESSION_TTL_MS, meta);
    await this.audit.log({ action: 'platform.login.success', actorUserId: String(user._id), ...meta });
    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: { id: String(user._id), fullName: user.fullName, email: user.email, role: user.role },
    };
  }

  private async rejectCode(user: PlatformUserDocument, meta: RequestMeta): Promise<never> {
    await this.users.recordLoginFailure(String(user._id));
    await this.audit.log({ action: 'platform.mfa.failed', actorUserId: String(user._id), ...meta });
    throw new UnauthorizedException('Invalid or already used code');
  }

  private assertNotLocked(user: PlatformUserDocument): void {
    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new HttpException('Too many failed attempts. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private issue(uid: string, purpose: MfaPayload['purpose']): string {
    return signToken({ uid, purpose, exp: Date.now() + MFA_TOKEN_TTL_MS }, this.signingKey);
  }

  private open(token: string, purpose: MfaPayload['purpose']): MfaPayload {
    const payload = verifyToken<MfaPayload>(token, this.signingKey);
    if (!payload || payload.purpose !== purpose) {
      throw new UnauthorizedException('MFA session expired. Please log in again.');
    }
    return payload;
  }
}