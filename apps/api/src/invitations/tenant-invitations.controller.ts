import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@collegeos/permissions';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import { AddMembershipDto } from '../tenancy/dto/add-membership.dto';
import { InvitationsService } from './invitations.service';

@ApiTags('tenant-invitations')
@Controller('tenant/invitations')
export class TenantInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @RequirePermissions(PERMISSIONS.MEMBERS_VIEW)
  @Get()
  async list(@Req() req: AuthedRequest, @Query() query: PaginationDto) {
    const { items, meta } = await this.invitations.list(req.tenant!, query.page, query.limit);
    return { message: 'OK', data: items, meta };
  }

  @RequirePermissions(PERMISSIONS.MEMBERS_INVITE)
  @Post()
  async invite(@Req() req: AuthedRequest, @Body() dto: AddMembershipDto) {
    const tenant = req.tenant!;
    const data = await this.invitations.invite(
      tenant.collegeId,
      dto,
      { kind: 'college', id: req.auth!.actorId, permissions: tenant.permissions },
      metaOf(req),
    );
    return { message: 'Invitation created', data };
  }

  @RequirePermissions(PERMISSIONS.MEMBERS_INVITE)
  @Delete(':id')
  @HttpCode(200)
  async revoke(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.invitations.revoke(req.tenant!, id, req.auth!.actorId, metaOf(req));
    return { message: 'Invitation revoked', data: null };
  }
}