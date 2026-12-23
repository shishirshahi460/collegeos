import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { definedEntries } from '../common/utils/defined-entries';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { ProgramsRepository, SessionsRepository } from './academics.repositories';
import { CreateSectionDto, ListSectionsDto, UpdateSectionDto } from './dto/section.dto';
import type { SectionDocument } from './schemas/section.schema';
import { SectionsRepository } from './structure.repositories';

const isDuplicate = (err: unknown) => (err as { code?: number }).code === 11000;
const DUPLICATE_MESSAGE = 'This program and session already has a section with that name';

@Injectable()
export class SectionsService {
  constructor(
    private readonly repo: SectionsRepository,
    private readonly programs: ProgramsRepository,
    private readonly sessions: SessionsRepository,
    private readonly audit: AuditService,
  ) {}

  async create(tenant: TenantContext, actorId: string, dto: CreateSectionDto, meta: RequestMeta) {
    const program = await this.programs.findById(tenant, dto.programId);
    if (!program || program.status !== 'active') {
      throw new BadRequestException('Program not found in this college');
    }
    const session = await this.sessions.findById(tenant, dto.academicSessionId);
    if (!session || session.status !== 'active') {
      throw new BadRequestException('Academic session not found in this college');
    }

    try {
      const doc = await this.repo.create(tenant, {
        programId: program._id,
        academicSessionId: session._id,
        name: dto.name,
        capacity: dto.capacity,
        createdBy: new Types.ObjectId(actorId),
        updatedBy: new Types.ObjectId(actorId),
      });
      await this.audit.log({
        action: 'section.created',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id: String(doc._id), name: doc.name },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException(DUPLICATE_MESSAGE);
      throw err;
    }
  }

  async list(tenant: TenantContext, query: ListSectionsDto) {
    const filter: Record<string, unknown> = {
      ...(query.programId ? { programId: new Types.ObjectId(query.programId) } : {}),
      ...(query.academicSessionId ? { academicSessionId: new Types.ObjectId(query.academicSessionId) } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const [total, rows] = await Promise.all([
      this.repo.count(tenant, filter),
      this.repo.find(tenant, filter, {
        sort: { name: 1 },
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
    if (!doc) throw new NotFoundException('Section not found');
    return this.toView(doc);
  }

  async update(tenant: TenantContext, actorId: string, id: string, dto: UpdateSectionDto, meta: RequestMeta) {
    const set = definedEntries(dto);
    if (Object.keys(set).length === 0) throw new BadRequestException('Nothing to update');
    set.updatedBy = new Types.ObjectId(actorId);

    try {
      const doc = await this.repo.updateById(tenant, id, set);
      if (!doc) throw new NotFoundException('Section not found');
      await this.audit.log({
        action: 'section.updated',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id, fields: Object.keys(set).filter((k) => k !== 'updatedBy') },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException(DUPLICATE_MESSAGE);
      throw err;
    }
  }

  async archive(tenant: TenantContext, actorId: string, id: string, meta: RequestMeta) {
    const doc = await this.repo.updateById(tenant, id, {
      status: 'archived',
      updatedBy: new Types.ObjectId(actorId),
    });
    if (!doc) throw new NotFoundException('Section not found');
    await this.audit.log({
      action: 'section.archived',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id },
      ...meta,
    });
    return this.toView(doc);
  }

  private toView(s: SectionDocument) {
    return {
      id: String(s._id),
      programId: String(s.programId),
      academicSessionId: String(s.academicSessionId),
      name: s.name,
      capacity: s.capacity,
      status: s.status,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    };
  }
}