import { Transform } from 'class-transformer';
import { IsIn, IsMongoId, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { ENROLLMENT_STATUSES, type EnrollmentStatus } from '../schemas/enrollment.schema';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ROLL = /^[A-Za-z0-9][A-Za-z0-9-]{0,19}$/;
const ROLL_MESSAGE = 'rollNumber must be 1-20 characters: letters, numbers and hyphens';

export class CreateEnrollmentDto {
  @IsMongoId()
  studentId!: string;

  @IsMongoId()
  sectionId!: string;

  @IsMongoId()
  termId!: string;

  @IsOptional()
  @Transform(trim)
  @Matches(ROLL, { message: ROLL_MESSAGE })
  rollNumber?: string;

  @IsOptional()
  @Matches(DATE, { message: 'enrollmentDate must be in YYYY-MM-DD format' })
  enrollmentDate?: string;
}

export class UpdateEnrollmentDto {
  @Transform(trim)
  @Matches(ROLL, { message: ROLL_MESSAGE })
  rollNumber!: string;
}

export class PromoteEnrollmentDto {
  @IsMongoId()
  termId!: string;

  @IsOptional()
  @IsMongoId()
  sectionId?: string;

  @IsOptional()
  @Transform(trim)
  @Matches(ROLL, { message: ROLL_MESSAGE })
  rollNumber?: string;

  @IsOptional()
  @Matches(DATE, { message: 'date must be in YYYY-MM-DD format' })
  date?: string;
}

export class TransferEnrollmentDto {
  @IsMongoId()
  sectionId!: string;

  @IsMongoId()
  termId!: string;

  @IsOptional()
  @Transform(trim)
  @Matches(ROLL, { message: ROLL_MESSAGE })
  rollNumber?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  reason?: string;

  @IsOptional()
  @Matches(DATE, { message: 'date must be in YYYY-MM-DD format' })
  date?: string;
}

export class EndEnrollmentDto {
  @IsIn(['completed', 'withdrawn'])
  status!: 'completed' | 'withdrawn';

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  reason?: string;

  @IsOptional()
  @Matches(DATE, { message: 'date must be in YYYY-MM-DD format' })
  date?: string;
}

export class ListEnrollmentsDto extends PaginationDto {
  @IsOptional()
  @IsMongoId()
  studentId?: string;

  @IsOptional()
  @IsMongoId()
  sectionId?: string;

  @IsOptional()
  @IsMongoId()
  programId?: string;

  @IsOptional()
  @IsMongoId()
  academicSessionId?: string;

  @IsOptional()
  @IsMongoId()
  termId?: string;

  @IsOptional()
  @IsIn(ENROLLMENT_STATUSES)
  status?: EnrollmentStatus;
}