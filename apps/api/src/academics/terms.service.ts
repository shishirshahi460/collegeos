import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { definedEntries } from '../common/utils/defined-entries';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { ProgramsRepository, TermsRepository } from './academics.repositories';
import { CreateTermDto, ListTermsDto, UpdateTermDto } from './dto/term.dto';
import type { TermDocument } from './schemas/term.schema';

const isDuplicate = (err: unknown) => (err as { code?: number }).code === 11000;
const DUPLICATE_MESSAGE = 'This program already has a term with that name or order';

@Injectable()
export class TermsService {
  constructor(
    private readonly repo: TermsRepository,
    private readonly programs: ProgramsRepository,
    private readonly audit: AuditService,
  ) {}

  async create(tenant: TenantContext, actorId: string, dto: CreateTermDto, meta: RequestMeta) {
    // Program isi college ko hunu parcha.
    const program = await this.programs.findById(tenant, dto.programId);
    if (!program || program.status !== 'active') {
      throw new BadRequestException('Program not found in this college');
    }
    try {
      const doc = await this.repo.create(tenant, {
        programId: program._id,
        name: dto.name,
        order: dto.order,
        createdBy: new Types.ObjectId(actorId),
      });
      await this.audit.log({
        action: 'term.created',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id: String(doc._id), programId: dto.programId },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException(DUPLICATE_MESSAGE);
      throw err;
    }
  }

  async list(tenant: TenantContext, query: ListTermsDto) {
    const filter: Record<string, unknown> = {
      ...(query.programId ? { programId: new Types.ObjectId(query.programId) } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const [total, rows] = await Promise.all([
      this.repo.count(tenant, filter),
      this.repo.find(tenant, filter, {
        sort: { order: 1 },
        skip: (query.page - 1) * query.limit,
        limit: query.limit,
      }),
    ]);
    return {
      items: rows.map((t) => this.toView(t)),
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
    if (!doc) throw new NotFoundException('Term not found');
    return this.toView(doc);
  }

  async update(tenant: TenantContext, id: string, dto: UpdateTermDto, actorId: string, meta: RequestMeta) {
    const set = definedEntries(dto);
    if (Object.keys(set).length === 0) throw new BadRequestException('Nothing to update');
    try {
      const doc = await this.repo.updateById(tenant, id, set);
      if (!doc) throw new NotFoundException('Term not found');
      await this.audit.log({
        action: 'term.updated',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id, fields: Object.keys(set) },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException(DUPLICATE_MESSAGE);
      throw err;
    }
  }

  async archive(tenant: TenantContext, id: string, actorId: string, meta: RequestMeta) {
    const doc = await this.repo.updateById(tenant, id, { status: 'archived' });
    if (!doc) throw new NotFoundException('Term not found');
    await this.audit.log({
      action: 'term.archived',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id },
      ...meta,
    });
    return this.toView(doc);
  }

  private toView(t: TermDocument) {
    return {
      id: String(t._id),
      programId: String(t.programId),
      name: t.name,
      order: t.order,
      status: t.status,
      createdAt: t.createdAt,
    };
  }
}