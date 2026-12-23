import { OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import {
  SUBJECT_KINDS,
  SUBJECT_STATUSES,
  type SubjectKind,
  type SubjectStatus,
} from '../schemas/subject.schema';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upperTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreateSubjectDto {
  @IsMongoId()
  programId!: string;

  @IsMongoId()
  termId!: string;

  @Transform(upperTrim)
  @Matches(/^[A-Z0-9-]{2,16}$/, { message: 'code must be 2-16 characters: letters, numbers and hyphens' })
  code!: string;

  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0)
  @Max(20)
  creditHours?: number;

  @IsOptional()
  @IsIn(SUBJECT_KINDS)
  kind?: SubjectKind;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(1000)
  fullMarks?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1000)
  passMarks?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1000)
  internalMarks?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1000)
  externalMarks?: number;
}

// programId badlina mildaina: subject arko program ko bhaye naya banaunu parcha.
export class UpdateSubjectDto extends PartialType(OmitType(CreateSubjectDto, ['programId'] as const)) {}

export class ListSubjectsDto extends PaginationDto {
  @IsOptional()
  @IsMongoId()
  programId?: string;

  @IsOptional()
  @IsMongoId()
  termId?: string;

  @IsOptional()
  @IsIn(SUBJECT_KINDS)
  kind?: SubjectKind;

  @IsOptional()
  @IsIn(SUBJECT_STATUSES)
  status?: SubjectStatus;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;
}