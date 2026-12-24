import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type StudentDocument = HydratedDocument<Student>;

export const STUDENT_STATUSES = ['active', 'graduated', 'withdrawn', 'archived'] as const;
export type StudentStatus = (typeof STUDENT_STATUSES)[number];

export const GENDERS = ['male', 'female', 'other'] as const;
export type Gender = (typeof GENDERS)[number];

export const GUARDIAN_RELATIONS = ['father', 'mother', 'guardian', 'grandparent', 'sibling', 'relative', 'other'] as const;
export type GuardianRelation = (typeof GUARDIAN_RELATIONS)[number];

@Schema({ _id: false })
export class StudentAddress {
  @Prop({ trim: true })
  province?: string;

  @Prop({ trim: true })
  district?: string;

  @Prop({ trim: true })
  municipality?: string;

  @Prop({ trim: true })
  ward?: string;

  @Prop({ trim: true })
  street?: string;
}
export const StudentAddressSchema = SchemaFactory.createForClass(StudentAddress);

@Schema()
export class Guardian {
  _id?: Types.ObjectId;

  @Prop({ required: true, trim: true })
  fullName!: string;

  @Prop({ type: String, enum: GUARDIAN_RELATIONS, required: true })
  relation!: GuardianRelation;

  @Prop({ trim: true })
  phone?: string;

  @Prop({ trim: true, lowercase: true })
  email?: string;

  @Prop({ trim: true })
  occupation?: string;

  @Prop({ type: StudentAddressSchema })
  address?: StudentAddress;

  @Prop({ default: false })
  isPrimary!: boolean;
}
export const GuardianSchema = SchemaFactory.createForClass(Guardian);

@Schema({ collection: 'students', timestamps: true })
export class Student {
  @Prop({ type: Types.ObjectId, required: true })
  collegeId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  studentCode!: string;

  @Prop({ required: true, trim: true })
  firstName!: string;

  @Prop({ trim: true })
  middleName?: string;

  @Prop({ required: true, trim: true })
  lastName!: string;

  // Date-only: "YYYY-MM-DD" (AD). Timestamp haina, tesaile timezone le date nasarne.
  @Prop()
  dateOfBirth?: string;

  @Prop({ type: String, enum: GENDERS })
  gender?: Gender;

  @Prop({ trim: true })
  phone?: string;

  @Prop({ trim: true, lowercase: true })
  email?: string;

  @Prop({ type: StudentAddressSchema })
  permanentAddress?: StudentAddress;

  @Prop({ type: StudentAddressSchema })
  temporaryAddress?: StudentAddress;

  @Prop({ type: [GuardianSchema], default: [] })
  guardians!: Guardian[];

  @Prop({ required: true })
  admissionDate!: string;

  @Prop({ type: String, enum: STUDENT_STATUSES, default: 'active' })
  status!: StudentStatus;

  @Prop({ type: Types.ObjectId })
  createdBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  updatedBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const StudentSchema = SchemaFactory.createForClass(Student);
StudentSchema.index({ collegeId: 1, studentCode: 1 }, { unique: true });
StudentSchema.index({ collegeId: 1, status: 1 });
StudentSchema.index({ collegeId: 1, lastName: 1, firstName: 1 });