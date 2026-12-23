import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { MembershipsRepository, RolesRepository } from './roles.repository';
import type { MembershipDocument } from './schemas/membership.schema';
import type { RoleDocument } from './schemas/role.schema';

const OWNER_KEY = 'college_owner';

@Injectable()
export class MembersAdminService {
  constructor(
    private readonly roles: RolesRepository,
    private readonly memberships: MembershipsRepository,
    private readonly audit: AuditService,
  ) {}

  /** Member isi college ko hunu parcha, aafu hoina, ra aafu bhanda badhi access bhako hoina. */
  private async loadTarget(tenant: TenantContext, actorId: string, membershipId: string) {
    const membership = await this.memberships.findById(tenant, membershipId);
    if (!membership) throw new NotFoundException('Member not found');
    if (String(membership.userId) === actorId) {
      throw new ForbiddenException('You cannot change your own membership');
    }

    const current = await this.roles.find(tenant, { _id: { $in: membership.roleIds } });
    const mine = new Set(tenant.permissions);
    const theirs = current.flatMap((r) => r.permissions);
    if (!theirs.every((p) => mine.has(p))) {
      throw new ForbiddenException('You cannot change a member who has more access than you');
    }
    return { membership, current };
  }

  /** Antim owner hataun/demote garna milena. */
  private async assertNotLastOwner(
    tenant: TenantContext,
    membership: MembershipDocument,
    current: RoleDocument[],
    newRoleIds?: string[],
  ): Promise<void> {
    const ownerRole = current.find((r) => r.key === OWNER_KEY);
    if (!ownerRole) return;
    if (newRoleIds?.includes(String(ownerRole._id))) return;

    const others = await this.memberships.count(tenant, {
      roleIds: ownerRole._id,
      status: 'active',
      _id: { $ne: membership._id },
    });
    if (others === 0) throw new ConflictException('A college must keep at least one owner');
  }

  async changeRoles(
    tenant: TenantContext,
    actorId: string,
    membershipId: string,
    roleIds: string[],
    meta: RequestMeta,
  ) {
    const { membership, current } = await this.loadTarget(tenant, actorId, membershipId);

    const newRoles = await this.roles.find(tenant, {
      _id: { $in: roleIds.map((id) => new Types.ObjectId(id)) },
      status: 'active',
    });
    if (newRoles.length !== roleIds.length) {
      throw new BadRequestException('One or more roles are not available in this college');
    }

    const mine = new Set(tenant.permissions);
    if (!newRoles.every((r) => r.permissions.every((p) => mine.has(p)))) {
      throw new ForbiddenException('You cannot give a role with more permissions than your own');
    }
    await this.assertNotLastOwner(tenant, membership, current, roleIds);

    const updated = await this.memberships.updateById(tenant, membershipId, {
      roleIds: newRoles.map((r) => r._id),
    });
    if (!updated) throw new NotFoundException('Member not found');

    await this.audit.log({
      action: 'member.roles_changed',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: {
        membershipId,
        from: current.map((r) => r.name),
        to: newRoles.map((r) => r.name),
      },
      ...meta,
    });
    return {
      id: String(updated._id),
      roles: newRoles.map((r) => ({ id: String(r._id), key: r.key, name: r.name })),
    };
  }

  async remove(tenant: TenantContext, actorId: string, membershipId: string, meta: RequestMeta) {
    const { membership, current } = await this.loadTarget(tenant, actorId, membershipId);
    await this.assertNotLastOwner(tenant, membership, current);

    await this.memberships.deleteById(tenant, membershipId);
    await this.audit.log({
      action: 'member.removed',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { membershipId, userId: String(membership.userId), roles: current.map((r) => r.name) },
      ...meta,
    });
  }
}