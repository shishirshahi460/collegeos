import { Controller, Get, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@collegeos/permissions';
import { PaginationDto } from '../common/dto/pagination.dto';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { TenantScoped } from '../common/decorators/tenant-scoped.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { MembershipsService } from './memberships.service';
import { RolesService } from './roles.service';

@ApiTags('tenant')
@Controller('tenant')
export class TenantController {
  constructor(
    private readonly roles: RolesService,
    private readonly memberships: MembershipsService,
  ) {}

  /** College ko member jo-kohi: college, aafno role ra permission. */
  @TenantScoped()
  @Get('me')
  me(@Req() req: AuthedRequest) {
    const t = req.tenant!;
    return {
      message: 'OK',
      data: {
        college: { id: t.collegeId, name: t.collegeName, subdomain: t.slug },
        roles: t.roles,
        permissions: t.permissions,
      },
    };
  }

  @RequirePermissions(PERMISSIONS.ROLES_VIEW)
  @Get('roles')
  async listRoles(@Req() req: AuthedRequest) {
    const roles = await this.roles.list(req.tenant!.collegeId);
    return {
      message: 'OK',
      data: roles.map((r) => ({
        id: String(r._id),
        key: r.key,
        name: r.name,
        description: r.description,
        isSystem: r.isSystem,
        status: r.status,
        permissions: r.permissions,
      })),
    };
  }

  @RequirePermissions(PERMISSIONS.MEMBERS_VIEW)
  @Get('members')
  async listMembers(@Req() req: AuthedRequest, @Query() query: PaginationDto) {
    const { items, meta } = await this.memberships.listMembers(
      req.tenant!.collegeId,
      query.page,
      query.limit,
    );
    return { message: 'OK', data: items, meta };
  }
}