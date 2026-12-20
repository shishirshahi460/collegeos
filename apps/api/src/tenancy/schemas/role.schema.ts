import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type RoleDocument = HydratedDocument<Role>;

@Schema({ collection: 'roles', timestamps: true })
export class Role {
  @Prop({ type: Types.ObjectId, required: true })
  collegeId!: Types.ObjectId;

  // System role ko lagi matra (jastai college_owner); custom role ma key hudaina.
  @Prop({ trim: true })
  key?: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ trim: true })
  description?: string;

  @Prop({ type: [String], default: [] })
  permissions!: string[];

  @Prop({ default: false })
  isSystem!: boolean;

  @Prop({ type: String, enum: ['active', 'inactive'], default: 'active' })
  status!: 'active' | 'inactive';
}

export const RoleSchema = SchemaFactory.createForClass(Role);
RoleSchema.index(
  { collegeId: 1, key: 1 },
  { unique: true, partialFilterExpression: { key: { $type: 'string' } } },
);
RoleSchema.index({ collegeId: 1, name: 1 }, { unique: true });