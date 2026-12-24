import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { AddressDto } from '../../colleges/dto/create-college.dto';
import { PaginationDto } from '../../common/dto/pagination.dto';
import {
  GENDERS,
  GUARDIAN_RELATIONS,
  STUDENT_STATUSES,
  type Gender,
  type GuardianRelation,
  type StudentStatus,
} from '../schemas/student.schema';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lowerTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATE_MESSAGE = 'must be a date in YYYY-MM-DD format';
const PHONE = /^\+?[0-9\s-]{7,20}$/;

/** Yi field haru ko lagi students.personal.view chahincha. */
export const PERSONAL_FIELDS = [
  'dateOfBirth',
  'gender',
  'phone',
  'email',
  'permanentAddress',
  'temporaryAddress',
] as const;

export class CreateStudentDto {
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  firstName!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  middleName?: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  lastName!: string;

  @IsOptional()
  @Matches(DATE, { message: `admissionDate ${DATE_MESSAGE}` })
  admissionDate?: string;

  @IsOptional()
  @Matches(DATE, { message: `dateOfBirth ${DATE_MESSAGE}` })
  dateOfBirth?: string;

  @IsOptional()
  @IsIn(GENDERS)
  gender?: Gender;

  @IsOptional()
  @Transform(trim)
  @Matches(PHONE, { message: 'phone must be a valid phone number' })
  phone?: string;

  @IsOptional()
  @Transform(lowerTrim)
  @IsEmail()
  email?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => AddressDto)
  permanentAddress?: AddressDto;

  @IsOptional()
  @ValidateNested()
  @Type(() => AddressDto)
  temporaryAddress?: AddressDto;
}

export class UpdateStudentDto extends PartialType(CreateStudentDto) {}

export class UpdateStudentStatusDto {
  // 'archived' yaha pardaina: archive ko lagi DELETE (students.archive permission).
  @IsIn(['active', 'graduated', 'withdrawn'])
  status!: 'active' | 'graduated' | 'withdrawn';
}

export class ListStudentsDto extends PaginationDto {
  @IsOptional()
  @IsIn(STUDENT_STATUSES)
  status?: StudentStatus;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class CreateGuardianDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  fullName!: string;

  @IsIn(GUARDIAN_RELATIONS)
  relation!: GuardianRelation;

  @IsOptional()
  @Transform(trim)
  @Matches(PHONE, { message: 'phone must be a valid phone number' })
  phone?: string;

  @IsOptional()
  @Transform(lowerTrim)
  @IsEmail()
  email?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  occupation?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => AddressDto)
  address?: AddressDto;

  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateGuardianDto extends PartialType(CreateGuardianDto) {}