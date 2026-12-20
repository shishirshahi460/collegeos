import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'crypto';
import { Model } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import type { Env } from '../config/env';
import { MailService } from '../mail/mail.service';
import { UsersService } from '../users/users.service';
import { RESET_TOKEN_TTL_MS, SESSION_TTL_MS } from './auth.constants';
import { PasswordService } from './password.service';
import { PasswordResetToken } from './schemas/password-reset-token.schema';
import { SessionsService } from './sessions.service';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(PasswordResetToken.name) private readonly resetTokens: Model<PasswordResetToken>,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionsService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async register(input: { fullName: string; email: string; password: string }) {
    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.users.create({
      fullName: input.fullName,
      email: input.email,
      passwordHash,
    });
    return { id: String(user._id), fullName: user.fullName, email: user.email };
  }

  async login(email: string, password: string, meta: RequestMeta) {
    const invalid = () => new UnauthorizedException('Invalid email or password');
    const user = await this.users.findByEmailWithPassword(email);

    if (!user) {
      await this.passwords.verifyAgainstDummy(password);
      await this.audit.log({ action: 'auth.login.failed', metadata: { reason: 'unknown_email' }, ...meta });
      throw invalid();
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      await this.audit.log({ action: 'auth.login.locked', actorUserId: String(user._id), ...meta });
      throw new HttpException('Too many failed attempts. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
    }

    const ok = await this.passwords.verify(user.passwordHash, password);
    if (!ok || user.status !== 'active') {
      if (!ok) await this.users.recordLoginFailure(String(user._id));
      await this.audit.log({
        action: 'auth.login.failed',
        actorUserId: String(user._id),
        metadata: { reason: ok ? 'inactive' : 'bad_password' },
        ...meta,
      });
      throw invalid();
    }

    await this.users.recordLoginSuccess(String(user._id));
    const session = await this.sessions.create('user', String(user._id), SESSION_TTL_MS, meta);
    await this.audit.log({ action: 'auth.login.success', actorUserId: String(user._id), ...meta });

    return {
      token: session.token,
      expiresAt: session.expiresAt,
      user: { id: String(user._id), fullName: user.fullName, email: user.email },
    };
  }

  async validateSession(token: string): Promise<AuthContext | null> {
    const session = await this.sessions.validate(token, 'user');
    if (!session) return null;
    const user = await this.users.findById(session.actorId);
    if (!user || user.status !== 'active') return null;
    return { actorType: 'user', actorId: session.actorId, sessionId: session.sessionId };
  }

  async logout(ctx: AuthContext, meta: RequestMeta): Promise<void> {
    await this.sessions.revoke(ctx.sessionId, 'user', ctx.actorId);
    await this.audit.log({ action: 'auth.logout', actorUserId: ctx.actorId, ...meta });
  }

  async me(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Authentication required');
    return { id: String(user._id), fullName: user.fullName, email: user.email, emailVerified: user.emailVerified };
  }

  async listSessions(ctx: AuthContext) {
    const rows = await this.sessions.list('user', ctx.actorId);
    return rows.map((r) => ({ ...r, current: r.id === ctx.sessionId }));
  }

  async revokeSession(ctx: AuthContext, sessionId: string, meta: RequestMeta): Promise<void> {
    const ok = await this.sessions.revoke(sessionId, 'user', ctx.actorId);
    if (!ok) throw new NotFoundException('Session not found');
    await this.audit.log({ action: 'auth.session.revoked', actorUserId: ctx.actorId, metadata: { sessionId }, ...meta });
  }

  async revokeOtherSessions(ctx: AuthContext, meta: RequestMeta): Promise<number> {
    const count = await this.sessions.revokeAll('user', ctx.actorId, ctx.sessionId);
    await this.audit.log({ action: 'auth.session.revoked_others', actorUserId: ctx.actorId, metadata: { count }, ...meta });
    return count;
  }

  /** Account chha ki chhaina bhanera kahile pani bataudaina (controller le same response dinchha). */
  async forgotPassword(email: string, meta: RequestMeta): Promise<void> {
    const user = await this.users.findByEmail(email);
    if (!user || user.status !== 'active') return;

    await this.resetTokens.deleteMany({ userId: user._id });
    const token = randomBytes(32).toString('base64url');
    await this.resetTokens.create({
      userId: user._id,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
    });

    const link = `${this.config.get('FRONTEND_URL', { infer: true })}/reset-password?token=${token}`;
    await this.mail.send(user.email, 'Reset your CollegeOS password', `Use this link within 30 minutes:\n${link}`);
    await this.audit.log({ action: 'auth.password.reset_requested', actorUserId: String(user._id), ...meta });
  }

  async resetPassword(token: string, newPassword: string, meta: RequestMeta): Promise<void> {
    // Atomic: ek token ek palta matra use huncha.
    const doc = await this.resetTokens
      .findOneAndUpdate(
        { tokenHash: sha256(token), usedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
        { $set: { usedAt: new Date() } },
      )
      .exec();
    if (!doc) throw new BadRequestException('Invalid or expired reset link');

    const userId = String(doc.userId);
    await this.users.setPassword(userId, await this.passwords.hash(newPassword));
    await this.sessions.revokeAll('user', userId);
    await this.audit.log({ action: 'auth.password.reset_completed', actorUserId: userId, ...meta });
  }
}