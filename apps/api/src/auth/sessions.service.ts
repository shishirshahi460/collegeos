import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'crypto';
import { isValidObjectId, Model, Types } from 'mongoose';
import type { ActorType } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { Session } from './schemas/session.schema';

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const TOUCH_AFTER_MS = 5 * 60_000;

@Injectable()
export class SessionsService {
  constructor(@InjectModel(Session.name) private readonly model: Model<Session>) {}

  async create(actorType: ActorType, actorId: string, ttlMs: number, meta: RequestMeta) {
    const token = randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + ttlMs);
    const doc = await this.model.create({
      actorType,
      actorId: new Types.ObjectId(actorId),
      tokenHash: sha256(token),
      expiresAt,
      ip: meta.ip,
      userAgent: meta.userAgent,
    });
    return { token, expiresAt, sessionId: String(doc._id) };
  }

  async validate(token: string, actorType: ActorType) {
    const session = await this.model
      .findOne({
        tokenHash: sha256(token),
        actorType,
        revokedAt: { $exists: false },
        expiresAt: { $gt: new Date() },
      })
      .exec();
    if (!session) return null;

    if (Date.now() - (session.lastUsedAt?.getTime() ?? 0) > TOUCH_AFTER_MS) {
      await this.model.updateOne({ _id: session._id }, { $set: { lastUsedAt: new Date() } });
    }
    return { sessionId: String(session._id), actorId: String(session.actorId) };
  }

  async list(actorType: ActorType, actorId: string) {
    const rows = await this.model
      .find({
        actorType,
        actorId: new Types.ObjectId(actorId),
        revokedAt: { $exists: false },
        expiresAt: { $gt: new Date() },
      })
      .sort({ lastUsedAt: -1 })
      .exec();
    return rows.map((s) => ({
      id: String(s._id),
      ip: s.ip,
      userAgent: s.userAgent,
      createdAt: s.createdAt,
      lastUsedAt: s.lastUsedAt,
      expiresAt: s.expiresAt,
    }));
  }

  /** Aafno session matra revoke garna milchha (actorId filter). */
  async revoke(sessionId: string, actorType: ActorType, actorId: string): Promise<boolean> {
    if (!isValidObjectId(sessionId)) return false;
    const res = await this.model.updateOne(
      { _id: sessionId, actorType, actorId: new Types.ObjectId(actorId), revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } },
    );
    return res.modifiedCount > 0;
  }

  async revokeAll(actorType: ActorType, actorId: string, exceptSessionId?: string): Promise<number> {
    const res = await this.model.updateMany(
      {
        actorType,
        actorId: new Types.ObjectId(actorId),
        revokedAt: { $exists: false },
        ...(exceptSessionId ? { _id: { $ne: new Types.ObjectId(exceptSessionId) } } : {}),
      },
      { $set: { revokedAt: new Date() } },
    );
    return res.modifiedCount;
  }
}