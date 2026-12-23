import { Body, Controller, Get, HttpCode, Patch, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@collegeos/permissions';
import { UpdateCollegeDto } from '../colleges/dto/update-college.dto';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import { CollegeProfileService } from './college-profile.service';

@ApiTags('college')
@Controller('college')
export class CollegeProfileController {
  constructor(private readonly profile: CollegeProfileService) {}

  @RequirePermissions(PERMISSIONS.COLLEGE_VIEW)
  @Get('profile')
  async get(@Req() req: AuthedRequest) {
    return { message: 'OK', data: await this.profile.get(req.tenant!) };
  }

  @RequirePermissions(PERMISSIONS.COLLEGE_UPDATE)
  @Patch('profile')
  @HttpCode(200)
  async update(@Req() req: AuthedRequest, @Body() dto: UpdateCollegeDto) {
    const data = await this.profile.update(req.tenant!, req.auth!.actorId, dto, metaOf(req));
    return { message: 'College profile updated', data };
  }
}