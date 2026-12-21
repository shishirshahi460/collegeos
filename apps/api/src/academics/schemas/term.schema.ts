import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type TermDocument = HydratedDocument<Term>;
export type TermStatus = 'active' | 'archived';
export const TERM_STATUSES: TermStatus[] = ['active', 'archived'];

/** Program ko ek period (Semester 1, Year 2...). Session haru ma yehi term dohorinchha. */
@Schema({ collection: 'terms', timestamps: true })
export class Term {
  @Prop({ type: Types.ObjectId, required: true })
  collegeId!: Types.ObjectId;

  @Prop({ type: Types.ObjectId, required: true })
  programId!: Types.ObjectId;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, min: 1, max: 50 })
  order!: number;

  @Prop({ type: String, enum: TERM_STATUSES, default: 'active' })
  status!: TermStatus;

  @Prop({ type: Types.ObjectId })
  createdBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const TermSchema = SchemaFactory.createForClass(Term);
TermSchema.index({ collegeId: 1, programId: 1, order: 1 }, { unique: true });
TermSchema.index({ collegeId: 1, programId: 1, name: 1 }, { unique: true });