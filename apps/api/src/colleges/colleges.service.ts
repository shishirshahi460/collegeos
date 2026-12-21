import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import type { AuthContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { PlatformUsersService } from '../platform-users/platform-users.service';
import { CreateCollegeDto } from './dto/create-college.dto';
import { ListCollegesDto } from './dto/list-colleges.dto';
import { UpdateCollegeDto } from './dto/update-college.dto';
import { UpdateStatusDto } from './dto/update-status.dto';
import { College, CollegeDocument } from './schemas/college.schema';
import { subdomainProblem } from './subdomain';

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class CollegesService {
  constructor(
    @InjectModel(College.name) private readonly model: Model<College>,
    private readonly platformUsers: PlatformUsersService,
    private readonly audit: AuditService,
  ) {}

  async create(dto: CreateCollegeDto, actor: AuthContext, meta: RequestMeta) {
    await this.assertSuperAdmin(actor.actorId);

    const problem = subdomainProblem(dto.subdomain);
    if (problem) throw new BadRequestException(problem);

    try {
      const college = await this.model.create({
        name: dto.name,
        subdomain: dto.subdomain,
        email: dto.email,
        phone: dto.phone,
        universityAffiliation: dto.universityAffiliation,
        address: dto.address ?? {},
        timezone: dto.timezone,
        currency: dto.currency,
        dateDisplay: dto.dateDisplay,
        createdBy: new Types.ObjectId(actor.actorId),
      });
      await this.audit.log({
        action: 'platform.college.created',
        actorUserId: actor.actorId,
        collegeId: String(college._id),
        metadata: { subdomain: college.subdomain },
        ...meta,
      });
      return this.toView(college);
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new ConflictException('This subdomain is already taken');
      }
      throw err;
    }
  }

  async list(query: ListCollegesDto) {
    const search = query.search ? new RegExp(escapeRegex(query.search), 'i') : null;
    const filter = {
      ...(query.status ? { status: query.status } : {}),
      ...(search ? { $or: [{ name: search }, { subdomain: search }] } : {}),
    };

    const [total, rows] = await Promise.all([
      this.model.countDocuments(filter).exec(),
      this.model
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .exec(),
    ]);

    return {
      items: rows.map((c) => this.toView(c)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async findOne(id: string) {
    return this.toView(await this.getOrThrow(id));
  }

  async update(id: string, dto: UpdateCollegeDto, actor: AuthContext, meta: RequestMeta) {
    await this.assertSuperAdmin(actor.actorId);
    await this.getOrThrow(id);

    // Pathayeko field matra update garne; address ko field haru alag alag (dot path).
    const { address, ...rest } = dto;
    const set: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(rest)) if (value !== undefined) set[key] = value;
    for (const [key, value] of Object.entries(address ?? {})) {
      if (value !== undefined) set[`address.${key}`] = value;
    }
    if (Object.keys(set).length === 0) throw new BadRequestException('Nothing to update');

    const updated = await this.model
      .findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after', runValidators: true })
      .exec();
    if (!updated) throw new NotFoundException('College not found');

    await this.audit.log({
      action: 'platform.college.updated',
      actorUserId: actor.actorId,
      collegeId: id,
      metadata: { fields: Object.keys(set) },
      ...meta,
    });
    return this.toView(updated);
  }

  async updateStatus(id: string, dto: UpdateStatusDto, actor: AuthContext, meta: RequestMeta) {
    await this.assertSuperAdmin(actor.actorId);
    const college = await this.getOrThrow(id);

    if (college.status === dto.status) {
      throw new ConflictException(`College is already ${dto.status}`);
    }
    if (dto.status === 'suspended' && !dto.reason) {
      throw new BadRequestException('A reason is required to suspend a college');
    }

    const update =
      dto.status === 'suspended'
        ? { $set: { status: dto.status, suspendedReason: dto.reason, suspendedAt: new Date() } }
        : { $set: { status: dto.status }, $unset: { suspendedReason: 1, suspendedAt: 1 } };

    const updated = await this.model.findByIdAndUpdate(id, update, { returnDocument: 'after' }).exec();
    if (!updated) throw new NotFoundException('College not found');

    await this.audit.log({
      action: 'platform.college.status_changed',
      actorUserId: actor.actorId,
      collegeId: id,
      metadata: { from: college.status, to: dto.status, reason: dto.reason },
      ...meta,
    });
    return this.toView(updated);
  }

  // ---------- helpers ----------
  private async getOrThrow(id: string): Promise<CollegeDocument> {
    if (!OBJECT_ID.test(id)) throw new NotFoundException('College not found');
    const college = await this.model.findById(id).exec();
    if (!college) throw new NotFoundException('College not found');
    return college;
  }

  private async assertSuperAdmin(actorId: string): Promise<void> {
    const user = await this.platformUsers.findById(actorId);
    if (!user || user.status !== 'active' || user.role !== 'super_admin') {
      throw new ForbiddenException('Only a platform super admin can do this');
    }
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
      status: c.status,
      enabledModules: c.enabledModules,
      suspendedReason: c.suspendedReason,
      suspendedAt: c.suspendedAt,
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
    };
  }
}