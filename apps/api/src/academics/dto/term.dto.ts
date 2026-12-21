import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsMongoId, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { TERM_STATUSES, type TermStatus } from '../schemas/term.schema';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateTermDto {
  @IsMongoId()
  programId!: string;

  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  order!: number;
}

export class UpdateTermDto {
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  order?: number;
}

export class ListTermsDto extends PaginationDto {
  @IsOptional()
  @IsMongoId()
  programId?: string;

  @IsOptional()
  @IsIn(TERM_STATUSES)
  status?: TermStatus;
}