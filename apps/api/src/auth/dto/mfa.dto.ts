import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class MfaTokenDto {
  @IsString()
  @MinLength(20)
  @MaxLength(1000)
  mfaToken!: string;
}

export class MfaCodeDto extends MfaTokenDto {
  @Matches(/^\d{6}$/, { message: 'code must be 6 digits' })
  code!: string;
}