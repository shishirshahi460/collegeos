import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { College } from '../colleges/schemas/college.schema';
import type { AuthContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { PlatformUsersService } from '../platform-users/platform-users.service';
import { UsersService } from '../users/users.service';
import { AddMembershipDto } from './dto/add-membership.dto';
import { MembershipsService } from './memberships.service';
import { RolesService } from './roles.service';

const OBJECT_ID = /^[a-f0-9]{24}$/i;

@Injectable()
export class PlatformMembershipsService {
  constructor(
    @InjectModel(College.name) private readonly colleges: Model<College>,
    private readonly platformUsers: PlatformUsersService,
    private readonly users: UsersService,
    private readonly roles: RolesService,
    private readonly memberships: MembershipsService,
    private readonly audit: AuditService,
  ) {}

  /** Existing user lai college ma role dinchha. Naya user invite garne flow Step 5 ma. */
  async add(collegeId: string, dto: AddMembershipDto, actor: AuthContext, meta: RequestMeta) {
    const admin = await this.platformUsers.findById(actor.actorId);
    if (!admin || admin.status !== 'active' || admin.role !== 'super_admin') {
      throw new ForbiddenException('Only a platform super admin can do this');
    }

    if (!OBJECT_ID.test(collegeId)) throw new NotFoundException('College not found');
    const college = await this.colleges.findById(collegeId).select('name subdomain').exec();
    if (!college) throw new NotFoundException('College not found');

    const user = await this.users.findByEmail(dto.email);
    if (!user) throw new NotFoundException('User not found');

    await this.roles.ensureDefaultRoles(collegeId);
    const role = await this.roles.findByKey(collegeId, dto.roleKey);
    if (!role) throw new BadRequestException('Unknown role');

    const membership = await this.memberships.add(collegeId, String(user._id), [role._id], actor.actorId);

    await this.audit.log({
      action: 'platform.membership.added',
      actorUserId: actor.actorId,
      collegeId,
      metadata: { userId: String(user._id), roleKey: dto.roleKey },
      ...meta,
    });

    return {
      id: String(membership._id),
      email: user.email,
      role: { key: role.key, name: role.name },
      college: { id: collegeId, subdomain: college.subdomain },
    };
  }
}