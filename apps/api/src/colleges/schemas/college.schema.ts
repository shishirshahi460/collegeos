import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Types } from 'mongoose';

export type CollegeDocument = HydratedDocument<College>;
export type CollegeStatus = 'pending' | 'active' | 'suspended' | 'inactive';
export type DateDisplay = 'AD' | 'BS' | 'BOTH';

export const COLLEGE_STATUSES: CollegeStatus[] = ['pending', 'active', 'suspended', 'inactive'];
export const DATE_DISPLAYS: DateDisplay[] = ['AD', 'BS', 'BOTH'];

@Schema({ _id: false })
export class CollegeAddress {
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
export const CollegeAddressSchema = SchemaFactory.createForClass(CollegeAddress);

@Schema({ collection: 'colleges', timestamps: true })
export class College {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  subdomain!: string;

  @Prop({ required: true, lowercase: true, trim: true })
  email!: string;

  @Prop({ trim: true })
  phone?: string;

  @Prop({ type: CollegeAddressSchema, default: () => ({}) })
  address!: CollegeAddress;

  @Prop({ trim: true })
  universityAffiliation?: string;

  @Prop({ default: 'Asia/Kathmandu' })
  timezone!: string;

  @Prop({ default: 'NPR' })
  currency!: string;

  @Prop({ type: String, enum: DATE_DISPLAYS, default: 'BOTH' })
  dateDisplay!: DateDisplay;

  @Prop({ trim: true, uppercase: true })
  studentCodePrefix?: string;

  @Prop({ default: '{PREFIX}-{YYYY}-{SEQ:4}' })
  studentCodePattern!: string;

  @Prop({ type: String, enum: COLLEGE_STATUSES, default: 'active', index: true })
  status!: CollegeStatus;

  // Plan/entitlement system (Phase 12) le bharchha.
  @Prop({ type: [String], default: [] })
  enabledModules!: string[];

  @Prop()
  suspendedReason?: string;

  @Prop()
  suspendedAt?: Date;

  @Prop({ type: Types.ObjectId })
  createdBy?: Types.ObjectId;

  createdAt?: Date;
  updatedAt?: Date;
}

export const CollegeSchema = SchemaFactory.createForClass(College);