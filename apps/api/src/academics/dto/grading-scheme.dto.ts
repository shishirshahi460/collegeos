import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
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
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { GRADING_STATUSES, type GradingStatus } from '../schemas/grading-scheme.schema';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upperTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class GradeBandDto {
  @Transform(trim)
  @Matches(/^[A-Za-z0-9+-]{1,4}$/, { message: 'grade must be 1-4 characters, for example A, B+ or F' })
  grade!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  minPercent!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(10)
  gradePoint!: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  description?: string;
}

export class CreateGradingSchemeDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  name!: string;

  @Transform(upperTrim)
  @Matches(/^[A-Z0-9-]{2,12}$/, { message: 'code must be 2-12 characters: letters, numbers and hyphens' })
  code!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(1)
  @Max(10)
  maxGpa?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(100)
  passPercent?: number;

  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => GradeBandDto)
  scale!: GradeBandDto[];
}

export class UpdateGradingSchemeDto extends PartialType(CreateGradingSchemeDto) {}

export class ListGradingSchemesDto extends PaginationDto {
  @IsOptional()
  @IsIn(GRADING_STATUSES)
  status?: GradingStatus;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class AssignGradingSchemeDto {
  // null = program se scheme hatauna
  @ValidateIf((o: AssignGradingSchemeDto) => o.gradingSchemeId !== null)
  @IsMongoId()
  gradingSchemeId!: string | null;
}