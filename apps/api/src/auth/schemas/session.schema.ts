import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SessionDocument = HydratedDocument<Session>;

@Schema({ collection: 'sessions', timestamps: true })
export class Session {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true })
  userId!: Types.ObjectId;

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
}

export const SessionSchema = SchemaFactory.createForClass(Session);
// Expire bhayeko session MongoDB le aafai hataucha.
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });