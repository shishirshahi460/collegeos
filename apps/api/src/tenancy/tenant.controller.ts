import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { COLLEGE_PERMISSIONS, PERMISSIONS } from '@collegeos/permissions';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { TenantScoped } from '../common/decorators/tenant-scoped.decorator';
import { PaginationDto } from '../common/dto/pagination.dto';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import { CustomRolesService } from './custom-roles.service';
import { CreateRoleDto, UpdateMemberRolesDto, UpdateRoleDto } from './dto/role.dto';
import { MembersAdminService } from './members-admin.service';
import { MembershipsService } from './memberships.service';
import { RolesService } from './roles.service';

@ApiTags('tenant')
@Controller('tenant')
export class TenantController {
  constructor(
    private readonly roles: RolesService,
    private readonly memberships: MembershipsService,
    private readonly customRoles: CustomRolesService,
    private readonly membersAdmin: MembersAdminService,
  ) {}

  /** College ko member jo-kohi: college, aafno role ra permission. */
  @TenantScoped()
  @Get('me')
  me(@Req() req: AuthedRequest) {
    const t = req.tenant!;
    return {
      message: 'OK',
      data: {
        college: { id: t.collegeId, name: t.collegeName, subdomain: t.slug, dateDisplay: t.dateDisplay },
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

  /** Role form ko lagi: sabai permission, ra aafule dina milne (grantable). */
  @RequirePermissions(PERMISSIONS.ROLES_VIEW)
  @Get('permissions')
  listPermissions(@Req() req: AuthedRequest) {
    const mine = new Set(req.tenant!.permissions);
    const groups = new Map<string, { permission: string; grantable: boolean }[]>();
    for (const permission of COLLEGE_PERMISSIONS) {
      const group = permission.split('.')[0];
      const items = groups.get(group) ?? [];
      items.push({ permission, grantable: mine.has(permission) });
      groups.set(group, items);
    }
    return {
      message: 'OK',
      data: Array.from(groups, ([group, permissions]) => ({ group, permissions })),
    };
  }

  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @Post('roles')
  async createRole(@Req() req: AuthedRequest, @Body() dto: CreateRoleDto) {
    const data = await this.customRoles.create(req.tenant!, req.auth!.actorId, dto, metaOf(req));
    return { message: 'Role created', data };
  }

  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @Patch('roles/:id')
  @HttpCode(200)
  async updateRole(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: UpdateRoleDto) {
    const data = await this.customRoles.update(req.tenant!, req.auth!.actorId, id, dto, metaOf(req));
    return { message: 'Role updated', data };
  }

  @RequirePermissions(PERMISSIONS.ROLES_MANAGE)
  @Delete('roles/:id')
  @HttpCode(200)
  async deleteRole(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.customRoles.remove(req.tenant!, req.auth!.actorId, id, metaOf(req));
    return { message: 'Role deleted', data: null };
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

  @RequirePermissions(PERMISSIONS.MEMBERS_UPDATE)
  @Patch('members/:id')
  @HttpCode(200)
  async changeMemberRoles(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Body() dto: UpdateMemberRolesDto,
  ) {
    const data = await this.membersAdmin.changeRoles(
      req.tenant!,
      req.auth!.actorId,
      id,
      dto.roleIds,
      metaOf(req),
    );
    return { message: 'Member updated', data };
  }

  @RequirePermissions(PERMISSIONS.MEMBERS_REMOVE)
  @Delete('members/:id')
  @HttpCode(200)
  async removeMember(@Req() req: AuthedRequest, @Param('id') id: string) {
    await this.membersAdmin.remove(req.tenant!, req.auth!.actorId, id, metaOf(req));
    return { message: 'Member removed', data: null };
  }
}