import { PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsMongoId,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { COLLEGE_PERMISSIONS } from '@collegeos/permissions';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

export class CreateRoleDto {
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(60)
  name!: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(200)
  description?: string;

  // Platform ko permission (colleges.manage) yaha pardaina: COLLEGE_PERMISSIONS ma chhaina.
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(80)
  @ArrayUnique()
  @IsIn(COLLEGE_PERMISSIONS as string[], { each: true })
  permissions!: string[];
}

export class UpdateRoleDto extends PartialType(CreateRoleDto) {}

export class UpdateMemberRolesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @ArrayUnique()
  @IsMongoId({ each: true })
  roleIds!: string[];
}