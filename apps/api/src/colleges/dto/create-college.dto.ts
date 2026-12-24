import { Transform, Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { IsCurrencyCode, IsTimezone } from '../../common/validators/locale.validators';
import { DATE_DISPLAYS, type DateDisplay } from '../schemas/college.schema';
import { IsStudentCodePattern } from '../../common/validators/student-code.validator';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const lowerTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toLowerCase() : value;

export class AddressDto {
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) province?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) district?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) municipality?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(20) ward?: string;
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) street?: string;
}

export class CreateCollegeDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name!: string;

  @Transform(lowerTrim)
  @Matches(/^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/, {
    message: 'subdomain must be 3-30 characters: lowercase letters, numbers and hyphens, starting and ending with a letter or number',
  })
  subdomain!: string;

  @Transform(lowerTrim)
  @IsEmail()
  email!: string;

  @IsOptional()
  @Transform(trim)
  @Matches(/^\+?[0-9\s-]{7,20}$/, { message: 'phone must be a valid phone number' })
  phone?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(150)
  universityAffiliation?: string;

  @IsOptional()
  @ValidateNested()
  @Type(() => AddressDto)
  address?: AddressDto;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  @IsTimezone()
  timezone?: string;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a 3-letter code like NPR' })
  @IsCurrencyCode()
  currency?: string;

  @IsOptional()
  @IsIn(DATE_DISPLAYS)
  dateDisplay?: DateDisplay;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z0-9-]{1,10}$/, { message: 'studentCodePrefix must be 1-10 characters: letters, numbers and hyphens' })
  studentCodePrefix?: string;

  @IsOptional()
  @Transform(trim)
  @IsStudentCodePattern()
  studentCodePattern?: string;
}