import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type PlatformUserDocument = HydratedDocument<PlatformUser>;
export type PlatformRole = 'super_admin' | 'support';

@Schema({ collection: 'platform_users', timestamps: true })
export class PlatformUser {
  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ required: true, select: false })
  passwordHash!: string;

  @Prop({ type: String, enum: ['super_admin', 'support'], default: 'support' })
  role!: PlatformRole;

  @Prop({ type: String, enum: ['active', 'inactive'], default: 'active' })
  status!: 'active' | 'inactive';

  @Prop({ default: false })
  mfaEnabled!: boolean;

  // AES-GCM le encrypt gareko TOTP secret
  @Prop({ select: false })
  mfaSecretEnc?: string;

  // Replay rokna: pachhillo accept bhayeko TOTP time-step
  @Prop({ default: 0 })
  mfaLastStep!: number;

  @Prop()
  lastLoginAt?: Date;

  @Prop({ default: 0 })
  failedLoginCount!: number;

  @Prop()
  lockedUntil?: Date;
}

export const PlatformUserSchema = SchemaFactory.createForClass(PlatformUser);