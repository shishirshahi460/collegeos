import { PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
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
  PROGRAM_STATUSES,
  STRUCTURE_TYPES,
  type ProgramStatus,
  type StructureType,
} from '../schemas/program.schema';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upperTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreateProgramDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  name!: string;

  @Transform(upperTrim)
  @Matches(/^[A-Z0-9-]{2,12}$/, { message: 'code must be 2-12 characters: letters, numbers and hyphens' })
  code!: string;

  @IsMongoId()
  departmentId!: string;

  @IsIn(STRUCTURE_TYPES)
  structureType!: StructureType;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(20)
  periodCount!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 1 })
  @Min(0.5)
  @Max(10)
  durationYears?: number;

  @IsOptional()
  @IsBoolean()
  creditSystem?: boolean;
}

export class UpdateProgramDto extends PartialType(CreateProgramDto) {}

export class ListProgramsDto extends PaginationDto {
  @IsOptional()
  @IsIn(PROGRAM_STATUSES)
  status?: ProgramStatus;

  @IsOptional()
  @IsIn(STRUCTURE_TYPES)
  structureType?: StructureType;

  @IsOptional()
  @IsMongoId()
  departmentId?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;
}