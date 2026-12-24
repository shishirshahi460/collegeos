import { BadRequestException, ForbiddenException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { College } from '../colleges/schemas/college.schema';
import type { TenantContext } from '../common/types/authed-request';
import { MembershipsService } from './memberships.service';
import { RolesService } from './roles.service';

const SLUG = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

@Injectable()
export class TenancyService {
  constructor(
    @InjectModel(College.name) private readonly colleges: Model<College>,
    private readonly memberships: MembershipsService,
    private readonly roles: RolesService,
  ) {}

  /**
   * Subdomain (header) sirf college chinna; adhikar membership bata aaucha.
   * College nabhako ra member nabhako duitai ma same 403, taki kun college chha bhanera nasikos.
   */
  async resolve(rawSlug: string | undefined, userId: string): Promise<TenantContext> {
    const slug = (rawSlug ?? '').trim().toLowerCase();
    if (!SLUG.test(slug)) throw new BadRequestException('College not specified');

    const denied = () => new ForbiddenException('You do not have access to this college');

    const college = await this.colleges.findOne({ subdomain: slug }).select('name subdomain status dateDisplay').exec();
    if (!college) throw denied();

    const collegeId = String(college._id);
    const membership = await this.memberships.findActive(userId, collegeId);
    if (!membership) throw denied();

    if (college.status !== 'active') {
      throw new ForbiddenException({ message: 'This college is not active', errorCode: 'TENANT_SUSPENDED' });
    }

    const roles = await this.roles.findActiveByIds(collegeId, membership.roleIds);
    const permissions = [...new Set(roles.flatMap((r) => r.permissions))];

    return {
      collegeId,
      slug: college.subdomain,
      collegeName: college.name,
      dateDisplay: college.dateDisplay,
      membershipId: String(membership._id),
      roles: roles.map((r) => ({ id: String(r._id), key: r.key, name: r.name })),
      permissions,
    };
  }
}