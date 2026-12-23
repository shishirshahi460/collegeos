import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { definedEntries } from '../common/utils/defined-entries';
import { CreateRoleDto, UpdateRoleDto } from './dto/role.dto';
import { MembershipsRepository, RolesRepository } from './roles.repository';
import type { RoleDocument } from './schemas/role.schema';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isDuplicate = (err: unknown) => (err as { code?: number }).code === 11000;

@Injectable()
export class CustomRolesService {
  constructor(
    private readonly roles: RolesRepository,
    private readonly memberships: MembershipsRepository,
    private readonly audit: AuditService,
  ) {}

  /** Aafnu bhanda badhi permission bhako role banaune/badalne/hataune milena. */
  private assertWithinOwn(tenant: TenantContext, permissions: readonly string[]): void {
    const mine = new Set(tenant.permissions);
    if (!permissions.every((p) => mine.has(p))) {
      throw new ForbiddenException('You cannot give or change a role with more permissions than your own');
    }
  }

  private async assertNameFree(tenant: TenantContext, name: string, exceptId?: string): Promise<void> {
    const found = await this.roles.findOne(tenant, { name: new RegExp(`^${escapeRegex(name)}$`, 'i') });
    if (found && String(found._id) !== exceptId) {
      throw new ConflictException('A role with this name already exists');
    }
  }

  async create(tenant: TenantContext, actorId: string, dto: CreateRoleDto, meta: RequestMeta) {
    this.assertWithinOwn(tenant, dto.permissions);
    await this.assertNameFree(tenant, dto.name);
    try {
      const doc = await this.roles.create(tenant, {
        name: dto.name,
        description: dto.description,
        permissions: dto.permissions,
        isSystem: false,
      });
      await this.audit.log({
        action: 'role.created',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id: String(doc._id), name: doc.name },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException('A role with this name already exists');
      throw err;
    }
  }

  async update(tenant: TenantContext, actorId: string, id: string, dto: UpdateRoleDto, meta: RequestMeta) {
    const role = await this.roles.findById(tenant, id);
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem) throw new ForbiddenException('System roles cannot be changed');
    this.assertWithinOwn(tenant, role.permissions);

    const set = definedEntries(dto);
    if (Object.keys(set).length === 0) throw new BadRequestException('Nothing to update');
    if (Array.isArray(set.permissions)) this.assertWithinOwn(tenant, set.permissions as string[]);
    if (typeof set.name === 'string') await this.assertNameFree(tenant, set.name, id);

    try {
      const doc = await this.roles.updateById(tenant, id, set);
      if (!doc) throw new NotFoundException('Role not found');
      await this.audit.log({
        action: 'role.updated',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id, fields: Object.keys(set) },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException('A role with this name already exists');
      throw err;
    }
  }

  async remove(tenant: TenantContext, actorId: string, id: string, meta: RequestMeta) {
    const role = await this.roles.findById(tenant, id);
    if (!role) throw new NotFoundException('Role not found');
    if (role.isSystem) throw new ForbiddenException('System roles cannot be deleted');
    this.assertWithinOwn(tenant, role.permissions);

    const inUse = await this.memberships.count(tenant, { roleIds: role._id });
    if (inUse > 0) throw new ConflictException(`This role is assigned to ${inUse} member(s)`);

    await this.roles.deleteById(tenant, id);
    await this.audit.log({
      action: 'role.deleted',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id, name: role.name },
      ...meta,
    });
  }

  private toView(r: RoleDocument) {
    return {
      id: String(r._id),
      key: r.key,
      name: r.name,
      description: r.description,
      isSystem: r.isSystem,
      status: r.status,
      permissions: r.permissions,
    };
  }
}