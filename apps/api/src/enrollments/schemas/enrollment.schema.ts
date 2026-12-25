import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type EnrollmentDocument = HydratedDocument<Enrollment>;

export const ENROLLMENT_STATUSES = ['active', 'completed', 'withdrawn', 'transferred'] as const;
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];

/** Student ko ek section/term ma ek avadhi. Promotion/transfer le naya record banaucha, purano history ma rahanchha. */
@Schema({ collection: 'enrollments', timestamps: true })
export class Enrollment {
  @Prop({ type: Types.ObjectId, required: true })
  collegeId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  studentId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  programId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  academicSessionId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  termId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  sectionId!: Types.ObjectId;

  @Prop({ trim: true })
  rollNumber?: string;

  // Date-only: "YYYY-MM-DD"
  @Prop({ required: true })
  enrollmentDate!: string;

  @Prop()
  endDate?: string;

  @Prop({ trim: true })
  endReason?: string;

  @Prop({ type: String, enum: ENROLLMENT_STATUSES, default: 'active' })
  status!: EnrollmentStatus;

  @Prop({ type: Types.ObjectId })
  previousEnrollmentId?: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  createdBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  updatedBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const EnrollmentSchema = SchemaFactory.createForClass(Enrollment);

// Ek student ko ek matra active enrollment (database le nai rokchha).
EnrollmentSchema.index(
  { collegeId: 1, studentId: 1 },
  { unique: true, partialFilterExpression: { status: 'active' }, name: 'one_active_enrollment_per_student' },
);
// Roll number active student haru ma section bhitra unique; enrollment sakepachhi khali huncha.
EnrollmentSchema.index(
  { collegeId: 1, sectionId: 1, rollNumber: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'active', rollNumber: { $type: 'string' } },
    name: 'unique_roll_per_active_section',
  },
);
EnrollmentSchema.index({ collegeId: 1, studentId: 1, createdAt: -1 });
EnrollmentSchema.index({ collegeId: 1, sectionId: 1, status: 1 });
EnrollmentSchema.index({ collegeId: 1, academicSessionId: 1, programId: 1, termId: 1 });