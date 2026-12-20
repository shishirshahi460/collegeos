import { HttpException, HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'crypto';
import { Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../common/types/authed-request';
import { UsersService } from '../users/users.service';
import { SESSION_TTL_DAYS } from './auth.constants';
import { PasswordService } from './password.service';
import { Session } from './schemas/session.schema';

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
}

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(Session.name) private readonly sessions: Model<Session>,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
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

    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_TTL_DAYS * 24 * 60 * 60 * 1000);
    await this.sessions.create({
      userId: user._id,
      tokenHash: sha256(token),
      expiresAt,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });

    await this.audit.log({ action: 'auth.login.success', actorUserId: String(user._id), ...meta });

    return {
      token,
      expiresAt,
      user: { id: String(user._id), fullName: user.fullName, email: user.email },
    };
  }

  async validateSession(token: string): Promise<AuthContext | null> {
    const session = await this.sessions
      .findOne({ tokenHash: sha256(token), revokedAt: { $exists: false }, expiresAt: { $gt: new Date() } })
      .exec();
    if (!session) return null;

    const user = await this.users.findById(String(session.userId));
    if (!user || user.status !== 'active') return null;

    return { userId: String(user._id), sessionId: String(session._id) };
  }

  async logout(ctx: AuthContext, meta: RequestMeta): Promise<void> {
    await this.sessions.updateOne({ _id: new Types.ObjectId(ctx.sessionId) }, { $set: { revokedAt: new Date() } });
    await this.audit.log({ action: 'auth.logout', actorUserId: ctx.userId, ...meta });
  }

  async me(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException('Authentication required');
    return {
      id: String(user._id),
      fullName: user.fullName,
      email: user.email,
      emailVerified: user.emailVerified,
    };
  }
}