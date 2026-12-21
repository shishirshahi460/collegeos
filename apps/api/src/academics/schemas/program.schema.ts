import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type ProgramDocument = HydratedDocument<Program>;
export type StructureType = 'semester' | 'annual' | 'term' | 'custom';
export type ProgramStatus = 'active' | 'archived';
export const STRUCTURE_TYPES: StructureType[] = ['semester', 'annual', 'term', 'custom'];
export const PROGRAM_STATUSES: ProgramStatus[] = ['active', 'archived'];

@Schema({ collection: 'programs', timestamps: true })
export class Program {
  @Prop({ type: Types.ObjectId, required: true })
  collegeId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  departmentId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, trim: true, uppercase: true })
  code!: string;

  @Prop({ type: String, enum: STRUCTURE_TYPES, required: true })
  structureType!: StructureType;

  // Kati ota period (8 semester, 4 year, 12 term). Hardcode haina, college le aafai rakhchha.
  @Prop({ required: true, min: 1, max: 20 })
  periodCount!: number;

  @Prop({ min: 0.5, max: 10 })
  durationYears?: number;

  @Prop({ default: false })
  creditSystem!: boolean;

  // Grading scheme aghillo step ma banchha; ahile khali.
  @Prop({ type: Types.ObjectId })
  gradingSchemeId?: Types.ObjectId;

  @Prop({ type: String, enum: PROGRAM_STATUSES, default: 'active' })
  status!: ProgramStatus;

  @Prop({ type: Types.ObjectId })
  createdBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  updatedBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const ProgramSchema = SchemaFactory.createForClass(Program);
ProgramSchema.index({ collegeId: 1, code: 1 }, { unique: true });
ProgramSchema.index({ collegeId: 1, departmentId: 1 });
ProgramSchema.index({ collegeId: 1, status: 1 });