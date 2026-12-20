import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type DepartmentDocument = HydratedDocument<Department>;
export type DepartmentStatus = 'active' | 'archived';
export const DEPARTMENT_STATUSES: DepartmentStatus[] = ['active', 'archived'];

@Schema({ collection: 'departments', timestamps: true })
export class Department {
  @Prop({ type: Types.ObjectId, required: true })
  collegeId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, trim: true, uppercase: true })
  code!: string;

  @Prop({ trim: true })
  description?: string;

  @Prop({ type: String, enum: DEPARTMENT_STATUSES, default: 'active' })
  status!: DepartmentStatus;

  @Prop({ type: Types.ObjectId })
  createdBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  updatedBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const DepartmentSchema = SchemaFactory.createForClass(Department);
// Code har college ma alag unique (College A ra B ma duitai ma "CS" hunna milchha).
DepartmentSchema.index({ collegeId: 1, code: 1 }, { unique: true });
DepartmentSchema.index({ collegeId: 1, status: 1 });