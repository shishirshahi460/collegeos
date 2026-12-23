import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { definedEntries } from '../common/utils/defined-entries';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { DepartmentsRepository } from '../departments/departments.repository';
import { ProgramsRepository, TermsRepository } from './academics.repositories';
import { CreateProgramDto, ListProgramsDto, UpdateProgramDto } from './dto/program.dto';
import type { ProgramDocument, StructureType } from './schemas/program.schema';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isDuplicate = (err: unknown) => (err as { code?: number }).code === 11000;
const LABELS: Record<Exclude<StructureType, 'custom'>, string> = {
  semester: 'Semester',
  annual: 'Year',
  term: 'Term',
};

@Injectable()
export class ProgramsService {
  constructor(
    private readonly repo: ProgramsRepository,
    private readonly terms: TermsRepository,
    private readonly departments: DepartmentsRepository,
    private readonly audit: AuditService,
  ) {}

  /** Department isi college ko hunu parcha (TenantRepository le arko college ko dekhaudaina) ra active. */
  private async requireActiveDepartment(tenant: TenantContext, departmentId: string): Promise<void> {
    const department = await this.departments.findById(tenant, departmentId);
    if (!department || department.status !== 'active') {
      throw new BadRequestException('Department not found in this college');
    }
  }

  async create(tenant: TenantContext, actorId: string, dto: CreateProgramDto, meta: RequestMeta) {
    await this.requireActiveDepartment(tenant, dto.departmentId);
    try {
      const doc = await this.repo.create(tenant, {
        name: dto.name,
        code: dto.code,
        departmentId: new Types.ObjectId(dto.departmentId),
        structureType: dto.structureType,
        periodCount: dto.periodCount,
        durationYears: dto.durationYears,
        creditSystem: dto.creditSystem ?? false,
        createdBy: new Types.ObjectId(actorId),
        updatedBy: new Types.ObjectId(actorId),
      });
      await this.audit.log({
        action: 'program.created',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id: String(doc._id), code: doc.code },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException('A program with this code already exists');
      throw err;
    }
  }

  async list(tenant: TenantContext, query: ListProgramsDto) {
    const search = query.search ? new RegExp(escapeRegex(query.search), 'i') : null;
    const filter: Record<string, unknown> = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.structureType ? { structureType: query.structureType } : {}),
      ...(query.departmentId ? { departmentId: new Types.ObjectId(query.departmentId) } : {}),
      ...(search ? { $or: [{ name: search }, { code: search }] } : {}),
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
      items: rows.map((p) => this.toView(p)),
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
    if (!doc) throw new NotFoundException('Program not found');
    return this.toView(doc);
  }

  async update(tenant: TenantContext, actorId: string, id: string, dto: UpdateProgramDto, meta: RequestMeta) {
    const set = definedEntries(dto);
    if (Object.keys(set).length === 0) throw new BadRequestException('Nothing to update');
    if (typeof set.departmentId === 'string') {
      await this.requireActiveDepartment(tenant, set.departmentId);
      set.departmentId = new Types.ObjectId(set.departmentId);
    }
    set.updatedBy = new Types.ObjectId(actorId);

    try {
      const doc = await this.repo.updateById(tenant, id, set);
      if (!doc) throw new NotFoundException('Program not found');
      await this.audit.log({
        action: 'program.updated',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id, fields: Object.keys(set).filter((k) => k !== 'updatedBy') },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException('A program with this code already exists');
      throw err;
    }
  }

  async archive(tenant: TenantContext, actorId: string, id: string, meta: RequestMeta) {
    const doc = await this.repo.updateById(tenant, id, {
      status: 'archived',
      updatedBy: new Types.ObjectId(actorId),
    });
    if (!doc) throw new NotFoundException('Program not found');
    await this.audit.log({
      action: 'program.archived',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id },
      ...meta,
    });
    return this.toView(doc);
  }

  /** periodCount anusar Semester 1..N / Year 1..N / Term 1..N. Bhaisakeko order skip hunchha. */
  async generateTerms(tenant: TenantContext, actorId: string, id: string, meta: RequestMeta) {
    const program = await this.repo.findById(tenant, id);
    if (!program) throw new NotFoundException('Program not found');
    if (program.status !== 'active') throw new BadRequestException('Program is archived');

    const type = program.structureType;
    if (type === 'custom') {
      throw new BadRequestException('Custom programs need their terms created manually');
    }
    const label = LABELS[type];

    const existing = await this.terms.find(tenant, { programId: program._id });
    const taken = new Set(existing.map((t) => t.order));
    const created: { id: string; name: string; order: number }[] = [];

    for (let order = 1; order <= program.periodCount; order += 1) {
      if (taken.has(order)) continue;
      try {
        const term = await this.terms.create(tenant, {
          programId: program._id,
          name: `${label} ${order}`,
          order,
          createdBy: new Types.ObjectId(actorId),
        });
        created.push({ id: String(term._id), name: term.name, order: term.order });
      } catch (err) {
        if (!isDuplicate(err)) throw err;
      }
    }

    await this.audit.log({
      action: 'program.terms_generated',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { programId: id, created: created.length },
      ...meta,
    });
    return { created, skipped: program.periodCount - created.length };
  }

  private toView(p: ProgramDocument) {
    return {
      id: String(p._id),
      name: p.name,
      code: p.code,
      departmentId: String(p.departmentId),
      structureType: p.structureType,
      periodCount: p.periodCount,
      durationYears: p.durationYears,
      creditSystem: p.creditSystem,
      gradingSchemeId: p.gradingSchemeId ? String(p.gradingSchemeId) : null,
      status: p.status,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    };
  }
}