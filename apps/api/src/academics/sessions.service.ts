import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { definedEntries } from '../common/utils/defined-entries';
import { isRealIsoDate } from '../common/utils/iso-date';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { SessionsRepository } from './academics.repositories';
import { CreateSessionDto, ListSessionsDto, UpdateSessionDto } from './dto/session.dto';
import type { AcademicSessionDocument } from './schemas/academic-session.schema';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isDuplicate = (err: unknown) => (err as { code?: number }).code === 11000;

@Injectable()
export class SessionsService {
  constructor(
    private readonly repo: SessionsRepository,
    private readonly audit: AuditService,
  ) {}

  private assertDates(startDate: string, endDate: string): void {
    if (!isRealIsoDate(startDate)) throw new BadRequestException('startDate is not a real date');
    if (!isRealIsoDate(endDate)) throw new BadRequestException('endDate is not a real date');
    if (endDate <= startDate) throw new BadRequestException('endDate must be after startDate');
  }

  async create(tenant: TenantContext, actorId: string, dto: CreateSessionDto, meta: RequestMeta) {
    this.assertDates(dto.startDate, dto.endDate);
    try {
      const doc = await this.repo.create(tenant, {
        name: dto.name,
        code: dto.code,
        startDate: dto.startDate,
        endDate: dto.endDate,
        createdBy: new Types.ObjectId(actorId),
        updatedBy: new Types.ObjectId(actorId),
      });
      await this.audit.log({
        action: 'academic_session.created',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id: String(doc._id), code: doc.code },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException('A session with this code already exists');
      throw err;
    }
  }

  async list(tenant: TenantContext, query: ListSessionsDto) {
    const search = query.search ? new RegExp(escapeRegex(query.search), 'i') : null;
    const filter: Record<string, unknown> = {
      ...(query.status ? { status: query.status } : {}),
      ...(search ? { $or: [{ name: search }, { code: search }] } : {}),
    };
    const [total, rows] = await Promise.all([
      this.repo.count(tenant, filter),
      this.repo.find(tenant, filter, {
        sort: { startDate: -1 },
        skip: (query.page - 1) * query.limit,
        limit: query.limit,
      }),
    ]);
    return {
      items: rows.map((s) => this.toView(s)),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async findOne(tenant: TenantContext, id: string) {
    const doc = await this.repo.findById(tenant, id);
    if (!doc) throw new NotFoundException('Session not found');
    return this.toView(doc);
  }

  async update(tenant: TenantContext, actorId: string, id: string, dto: UpdateSessionDto, meta: RequestMeta) {
    const existing = await this.repo.findById(tenant, id);
    if (!existing) throw new NotFoundException('Session not found');

    const set = definedEntries(dto);
    if (Object.keys(set).length === 0) throw new BadRequestException('Nothing to update');
    this.assertDates(
      (set.startDate as string | undefined) ?? existing.startDate,
      (set.endDate as string | undefined) ?? existing.endDate,
    );
    set.updatedBy = new Types.ObjectId(actorId);

    try {
      const doc = await this.repo.updateById(tenant, id, set);
      if (!doc) throw new NotFoundException('Session not found');
      await this.audit.log({
        action: 'academic_session.updated',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id, fields: Object.keys(set).filter((k) => k !== 'updatedBy') },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException('A session with this code already exists');
      throw err;
    }
  }

  /** College ko arko current session hatera yo lai current banaucha. */
  async setCurrent(tenant: TenantContext, actorId: string, id: string, meta: RequestMeta) {
    const target = await this.repo.findById(tenant, id);
    if (!target) throw new NotFoundException('Session not found');
    if (target.status !== 'active') throw new BadRequestException('An archived session cannot be current');

    await this.repo.updateMany(tenant, { isCurrent: true }, { isCurrent: false });
    try {
      const doc = await this.repo.updateById(tenant, id, {
        isCurrent: true,
        updatedBy: new Types.ObjectId(actorId),
      });
      if (!doc) throw new NotFoundException('Session not found');
      await this.audit.log({
        action: 'academic_session.set_current',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) {
        throw new ConflictException('The current session changed at the same time. Please try again.');
      }
      throw err;
    }
  }

  async archive(tenant: TenantContext, actorId: string, id: string, meta: RequestMeta) {
    const doc = await this.repo.updateById(tenant, id, {
      status: 'archived',
      isCurrent: false,
      updatedBy: new Types.ObjectId(actorId),
    });
    if (!doc) throw new NotFoundException('Session not found');
    await this.audit.log({
      action: 'academic_session.archived',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id },
      ...meta,
    });
    return this.toView(doc);
  }

  private toView(s: AcademicSessionDocument) {
    return {
      id: String(s._id),
      name: s.name,
      code: s.code,
      startDate: s.startDate,
      endDate: s.endDate,
      isCurrent: s.isCurrent,
      status: s.status,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    };
  }
}