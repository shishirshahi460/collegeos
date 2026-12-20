import { OmitType, PartialType } from '@nestjs/swagger';
import { CreateCollegeDto } from './create-college.dto';

// subdomain college banepachhi badalna milena (URL haru bigrinchhan).
export class UpdateCollegeDto extends PartialType(OmitType(CreateCollegeDto, ['subdomain'] as const)) {}