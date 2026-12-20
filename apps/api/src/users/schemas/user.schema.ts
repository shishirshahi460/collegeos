import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';

export type UserDocument = HydratedDocument<User>;
export type UserStatus = 'active' | 'inactive' | 'locked';

@Schema({ collection: 'users', timestamps: true })
export class User {
  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ trim: true })
  phone?: string;

  @Prop({ required: true, select: false })
  passwordHash!: string;

  @Prop({ type: String, enum: ['active', 'inactive', 'locked'], default: 'active' })
  status!: UserStatus;

  @Prop({ default: false })
  emailVerified!: boolean;

  @Prop()
  lastLoginAt?: Date;

  @Prop({ default: 0 })
  failedLoginCount!: number;

  @Prop()
  lockedUntil?: Date;
}

export const UserSchema = SchemaFactory.createForClass(User);