import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SectionDocument = HydratedDocument<Section>;
export type SectionStatus = 'active' | 'archived';
export const SECTION_STATUSES: SectionStatus[] = ['active', 'archived'];

/** Program + academic session (batch) ko Section A, B ... */
@Schema({ collection: 'sections', timestamps: true })
export class Section {
  @Prop({ type: Types.ObjectId, required: true })
  collegeId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  programId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  academicSessionId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ min: 1, max: 500 })
  capacity?: number;

  @Prop({ type: String, enum: SECTION_STATUSES, default: 'active' })
  status!: SectionStatus;

  @Prop({ type: Types.ObjectId })
  createdBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  updatedBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const SectionSchema = SchemaFactory.createForClass(Section);
SectionSchema.index({ collegeId: 1, programId: 1, academicSessionId: 1, name: 1 }, { unique: true });
SectionSchema.index({ collegeId: 1, status: 1 });