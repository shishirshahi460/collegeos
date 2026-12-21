import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { PaginationDto } from '../../common/dto/pagination.dto';
import { SESSION_STATUSES, type SessionStatus } from '../schemas/academic-session.schema';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const upperTrim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export class CreateSessionDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  name!: string;

  @Transform(upperTrim)
  @Matches(/^[A-Z0-9-]{2,16}$/, { message: 'code must be 2-16 characters: letters, numbers and hyphens' })
  code!: string;

  @Matches(DATE, { message: 'startDate must be in YYYY-MM-DD format' })
  startDate!: string;

  @Matches(DATE, { message: 'endDate must be in YYYY-MM-DD format' })
  endDate!: string;
}

export class UpdateSessionDto extends PartialType(CreateSessionDto) {}

export class ListSessionsDto extends PaginationDto {
  @IsOptional()
  @IsIn(SESSION_STATUSES)
  status?: SessionStatus;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  search?: string;
}