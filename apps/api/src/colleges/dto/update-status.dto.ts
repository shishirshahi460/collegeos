import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';

export const SETTABLE_STATUSES = ['active', 'suspended', 'inactive'] as const;
export type SettableStatus = (typeof SETTABLE_STATUSES)[number];

export class UpdateStatusDto {
  @IsIn(SETTABLE_STATUSES)
  status!: SettableStatus;

  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(500)
  reason?: string;
}