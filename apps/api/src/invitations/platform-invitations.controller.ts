import { Body, Controller, Param, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PlatformOnly } from '../common/decorators/platform-only.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import { AddMembershipDto } from '../tenancy/dto/add-membership.dto';
import { InvitationsService } from './invitations.service';

@ApiTags('platform-invitations')
@PlatformOnly()
@Controller('platform/colleges')
export class PlatformInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post(':id/invitations')
  async invite(@Param('id') id: string, @Body() dto: AddMembershipDto, @Req() req: AuthedRequest) {
    const data = await this.invitations.inviteAsPlatform(id, dto, req.auth!.actorId, metaOf(req));
    return { message: 'Invitation created', data };
  }
}