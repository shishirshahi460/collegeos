import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type MembershipDocument = HydratedDocument<Membership>;
export type MembershipStatus = 'active' | 'invited' | 'suspended';

@Schema({ collection: 'memberships', timestamps: true })
export class Membership {
  @Prop({ type: Types.ObjectId, required: true })
  userId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  collegeId!: Types.ObjectId;

  @Prop({ type: [Types.ObjectId], default: [] })
  roleIds!: Types.ObjectId[];

  @Prop({ type: String, enum: ['active', 'invited', 'suspended'], default: 'active' })
  status!: MembershipStatus;

  @Prop({ type: Types.ObjectId })
  invitedBy?: Types.ObjectId;

  createdAt?: Date;
}

export const MembershipSchema = SchemaFactory.createForClass(Membership);
MembershipSchema.index({ userId: 1, collegeId: 1 }, { unique: true });
MembershipSchema.index({ collegeId: 1, status: 1 });