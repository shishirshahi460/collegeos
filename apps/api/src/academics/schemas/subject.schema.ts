import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type SubjectDocument = HydratedDocument<Subject>;
export type SubjectKind = 'compulsory' | 'elective';
export type SubjectStatus = 'active' | 'archived';
export const SUBJECT_KINDS: SubjectKind[] = ['compulsory', 'elective'];
export const SUBJECT_STATUSES: SubjectStatus[] = ['active', 'archived'];

@Schema({ collection: 'subjects', timestamps: true })
export class Subject {
  @Prop({ type: Types.ObjectId, required: true })
  collegeId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  programId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  termId!: Types.ObjectId;

  @Prop({ required: true, trim: true, uppercase: true })
  code!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ min: 0, max: 20 })
  creditHours?: number;

  @Prop({ type: String, enum: SUBJECT_KINDS, default: 'compulsory' })
  kind!: SubjectKind;

  @Prop({ required: true, min: 1, max: 1000, default: 100 })
  fullMarks!: number;

  @Prop({ min: 0, max: 1000 })
  passMarks?: number;

  @Prop({ min: 0, max: 1000 })
  internalMarks?: number;

  @Prop({ min: 0, max: 1000 })
  externalMarks?: number;

  @Prop({ type: String, enum: SUBJECT_STATUSES, default: 'active' })
  status!: SubjectStatus;

  @Prop({ type: Types.ObjectId })
  createdBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  updatedBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const SubjectSchema = SchemaFactory.createForClass(Subject);
SubjectSchema.index({ collegeId: 1, programId: 1, code: 1 }, { unique: true });
SubjectSchema.index({ collegeId: 1, programId: 1, termId: 1 });
SubjectSchema.index({ collegeId: 1, status: 1 });