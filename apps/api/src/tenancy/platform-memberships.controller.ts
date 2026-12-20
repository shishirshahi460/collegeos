import { Body, Controller, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PlatformOnly } from '../common/decorators/platform-only.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import { AddMembershipDto } from './dto/add-membership.dto';
import { PlatformMembershipsService } from './platform-memberships.service';

@ApiTags('platform-memberships')
@PlatformOnly()
@Controller('platform/colleges')
export class PlatformMembershipsController {
  constructor(private readonly service: PlatformMembershipsService) {}

  @Post(':id/memberships')
  async add(@Param('id') id: string, @Body() dto: AddMembershipDto, @Req() req: AuthedRequest) {
    const data = await this.service.add(id, dto, req.auth!, metaOf(req));
    return { message: 'Member added', data };
  }
}