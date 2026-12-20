import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SessionDocument = HydratedDocument<Session>;

@Schema({ collection: 'sessions', timestamps: true })
export class Session {
  @Prop({ type: String, enum: ['user', 'platform'], required: true })
  actorType!: 'user' | 'platform';

  @Prop({ type: Types.ObjectId, required: true })
  actorId!: Types.ObjectId;

  // Token ko SHA-256 hash matra; asal token cookie ma matra hunchha.
  @Prop({ required: true, unique: true })
  tokenHash!: string;

  @Prop({ required: true })
  expiresAt!: Date;

  @Prop()
  revokedAt?: Date;

  @Prop()
  ip?: string;

  @Prop()
  userAgent?: string;

  @Prop({ default: Date.now })
  lastUsedAt!: Date;

  createdAt?: Date;
}

export const SessionSchema = SchemaFactory.createForClass(Session);
SessionSchema.index({ actorType: 1, actorId: 1 });
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });