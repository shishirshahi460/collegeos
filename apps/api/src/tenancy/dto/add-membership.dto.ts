import { Transform } from 'class-transformer';
import { IsEmail, IsIn } from 'class-validator';
import { ROLE_PRESETS } from '@collegeos/permissions';

export class AddMembershipDto {
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  email!: string;

  @IsIn(ROLE_PRESETS.map((r) => r.key))
  roleKey!: string;
}