import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { College, CollegeDocument } from '../colleges/schemas/college.schema';
import { UpdateCollegeDto } from '../colleges/dto/update-college.dto';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { definedEntries } from '../common/utils/defined-entries';

/**
 * College khud tenant ho (collegeId field chhaina, _id nai tenant ID).
 * Tesaile yaha id tenant context bata matra aaucha, request bata kahile pani hoina.
 */
@Injectable()
export class CollegeProfileService {
  constructor(
    @InjectModel(College.name) private readonly model: Model<College>,
    private readonly audit: AuditService,
  ) {}

  async get(tenant: TenantContext) {
    const college = await this.model.findById(tenant.collegeId).exec();
    if (!college) throw new NotFoundException('College not found');
    return this.toView(college);
  }

  async update(tenant: TenantContext, actorId: string, dto: UpdateCollegeDto, meta: RequestMeta) {
    const { address, ...rest } = dto;
    const set = definedEntries(rest);
    for (const [key, value] of Object.entries(address ?? {})) {
      if (value !== undefined) set[`address.${key}`] = value;
    }
    if (Object.keys(set).length === 0) throw new BadRequestException('Nothing to update');

    const updated = await this.model
      .findByIdAndUpdate(tenant.collegeId, { $set: set }, { returnDocument: 'after', runValidators: true })
      .exec();
    if (!updated) throw new NotFoundException('College not found');

    await this.audit.log({
      action: 'college.profile_updated',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { fields: Object.keys(set) },
      ...meta,
    });
    return this.toView(updated);
  }

  private toView(c: CollegeDocument) {
    return {
      id: String(c._id),
      name: c.name,
      subdomain: c.subdomain,
      email: c.email,
      phone: c.phone,
      address: {
        province: c.address?.province,
        district: c.address?.district,
        municipality: c.address?.municipality,
        ward: c.address?.ward,
        street: c.address?.street,
      },
      universityAffiliation: c.universityAffiliation,
      timezone: c.timezone,
      currency: c.currency,
      dateDisplay: c.dateDisplay,
      studentCodePrefix: c.studentCodePrefix,
      studentCodePattern: c.studentCodePattern ?? '{PREFIX}-{YYYY}-{SEQ:4}',
      status: c.status,
      enabledModules: c.enabledModules,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }
}