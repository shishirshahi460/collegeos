import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type GradingSchemeDocument = HydratedDocument<GradingScheme>;
export type GradingStatus = 'active' | 'archived';
export const GRADING_STATUSES: GradingStatus[] = ['active', 'archived'];

@Schema({ _id: false })
export class GradeBandEntry {
  @Prop({ required: true, trim: true })
  grade!: string;

  @Prop({ required: true, min: 0, max: 100 })
  minPercent!: number;

  @Prop({ required: true, min: 0 })
  gradePoint!: number;

  @Prop({ trim: true })
  description?: string;
}
export const GradeBandEntrySchema = SchemaFactory.createForClass(GradeBandEntry);

@Schema({ collection: 'grading_schemes', timestamps: true })
export class GradingScheme {
  @Prop({ type: Types.ObjectId, required: true })
  collegeId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, trim: true, uppercase: true })
  code!: string;

  @Prop({ required: true, min: 1, max: 10, default: 4 })
  maxGpa!: number;

  @Prop({ required: true, min: 0, max: 100, default: 40 })
  passPercent!: number;

  @Prop({ type: [GradeBandEntrySchema], required: true })
  scale!: GradeBandEntry[];

  @Prop({ type: String, enum: GRADING_STATUSES, default: 'active' })
  status!: GradingStatus;

  @Prop({ type: Types.ObjectId })
  createdBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  updatedBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const GradingSchemeSchema = SchemaFactory.createForClass(GradingScheme);
GradingSchemeSchema.index({ collegeId: 1, code: 1 }, { unique: true });
GradingSchemeSchema.index({ collegeId: 1, status: 1 });