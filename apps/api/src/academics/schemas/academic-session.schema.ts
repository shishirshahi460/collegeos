import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type AcademicSessionDocument = HydratedDocument<AcademicSession>;
export type SessionStatus = 'active' | 'archived';
export const SESSION_STATUSES: SessionStatus[] = ['active', 'archived'];

@Schema({ collection: 'academic_sessions', timestamps: true })
export class AcademicSession {
  @Prop({ type: Types.ObjectId, required: true })
  collegeId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, trim: true, uppercase: true })
  code!: string;

  // Date-only: "YYYY-MM-DD" string (timestamp haina).
  @Prop({ required: true })
  startDate!: string;

  @Prop({ required: true })
  endDate!: string;

  @Prop({ default: false })
  isCurrent!: boolean;

  @Prop({ type: String, enum: SESSION_STATUSES, default: 'active' })
  status!: SessionStatus;

  @Prop({ type: Types.ObjectId })
  createdBy?: Types.ObjectId;

  @Prop({ type: Types.ObjectId })
  updatedBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const AcademicSessionSchema = SchemaFactory.createForClass(AcademicSession);
AcademicSessionSchema.index({ collegeId: 1, code: 1 }, { unique: true });
// Ek college ma ek matra "current" session (database le nai rokchha).
AcademicSessionSchema.index(
  { collegeId: 1 },
  { unique: true, partialFilterExpression: { isCurrent: true }, name: 'one_current_session_per_college' },
);