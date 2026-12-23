import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { definedEntries } from '../common/utils/defined-entries';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { ProgramsRepository, TermsRepository } from './academics.repositories';
import { CreateSubjectDto, ListSubjectsDto, UpdateSubjectDto } from './dto/subject.dto';
import type { SubjectDocument } from './schemas/subject.schema';
import { SubjectsRepository } from './structure.repositories';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isDuplicate = (err: unknown) => (err as { code?: number }).code === 11000;
const DUPLICATE_MESSAGE = 'This program already has a subject with that code';

interface Marks {
  fullMarks: number;
  passMarks?: number | null;
  internalMarks?: number | null;
  externalMarks?: number | null;
}

function marksProblem(m: Marks): string | null {
  const hasInternal = m.internalMarks != null;
  const hasExternal = m.externalMarks != null;
  if (hasInternal !== hasExternal) return 'Internal and external marks must be given together';
  if (m.passMarks != null && m.passMarks > m.fullMarks) return 'passMarks cannot be more than fullMarks';
  if (hasInternal && hasExternal) {
    const sum = (m.internalMarks as number) + (m.externalMarks as number);
    if (Math.abs(sum - m.fullMarks) > 1e-9) return 'Internal and external marks must add up to fullMarks';
  }
  return null;
}

@Injectable()
export class SubjectsService {
  constructor(
    private readonly repo: SubjectsRepository,
    private readonly programs: ProgramsRepository,
    private readonly terms: TermsRepository,
    private readonly audit: AuditService,
  ) {}

  /** Term isi college ko, isi program ko, ra active hunu parcha. */
  private async requireTerm(tenant: TenantContext, programId: Types.ObjectId | string, termId: string) {
    const term = await this.terms.findById(tenant, termId);
    if (!term || term.status !== 'active' || String(term.programId) !== String(programId)) {
      throw new BadRequestException('Term not found in this program');
    }
    return term;
  }

  async create(tenant: TenantContext, actorId: string, dto: CreateSubjectDto, meta: RequestMeta) {
    const program = await this.programs.findById(tenant, dto.programId);
    if (!program || program.status !== 'active') {
      throw new BadRequestException('Program not found in this college');
    }
    const term = await this.requireTerm(tenant, program._id, dto.termId);

    const fullMarks = dto.fullMarks ?? 100;
    const problem = marksProblem({
      fullMarks,
      passMarks: dto.passMarks,
      internalMarks: dto.internalMarks,
      externalMarks: dto.externalMarks,
    });
    if (problem) throw new BadRequestException(problem);

    try {
      const doc = await this.repo.create(tenant, {
        programId: program._id,
        termId: term._id,
        code: dto.code,
        name: dto.name,
        creditHours: dto.creditHours,
        kind: dto.kind ?? 'compulsory',
        fullMarks,
        passMarks: dto.passMarks,
        internalMarks: dto.internalMarks,
        externalMarks: dto.externalMarks,
        createdBy: new Types.ObjectId(actorId),
        updatedBy: new Types.ObjectId(actorId),
      });
      await this.audit.log({
        action: 'subject.created',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id: String(doc._id), code: doc.code },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException(DUPLICATE_MESSAGE);
      throw err;
    }
  }

  async list(tenant: TenantContext, query: ListSubjectsDto) {
    const search = query.search ? new RegExp(escapeRegex(query.search), 'i') : null;
    const filter: Record<string, unknown> = {
      ...(query.programId ? { programId: new Types.ObjectId(query.programId) } : {}),
      ...(query.termId ? { termId: new Types.ObjectId(query.termId) } : {}),
      ...(query.kind ? { kind: query.kind } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(search ? { $or: [{ name: search }, { code: search }] } : {}),
    };
    const [total, rows] = await Promise.all([
      this.repo.count(tenant, filter),
      this.repo.find(tenant, filter, {
        sort: { code: 1 },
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
    if (!doc) throw new NotFoundException('Subject not found');
    return this.toView(doc);
  }

  async update(tenant: TenantContext, actorId: string, id: string, dto: UpdateSubjectDto, meta: RequestMeta) {
    const existing = await this.repo.findById(tenant, id);
    if (!existing) throw new NotFoundException('Subject not found');

    const set = definedEntries(dto);
    if (Object.keys(set).length === 0) throw new BadRequestException('Nothing to update');

    if (typeof set.termId === 'string') {
      const term = await this.requireTerm(tenant, existing.programId, set.termId);
      set.termId = term._id;
    }

    // Marks: pathayeko value (null bhaye hataune) nabhaye purano rakhne, ani jodera feri jaanch.
    const pick = (key: 'fullMarks' | 'passMarks' | 'internalMarks' | 'externalMarks') =>
      key in set ? (set[key] as number | null) : (existing[key] as number | undefined);
    const problem = marksProblem({
      fullMarks: (pick('fullMarks') as number | null) ?? 100,
      passMarks: pick('passMarks'),
      internalMarks: pick('internalMarks'),
      externalMarks: pick('externalMarks'),
    });
    if (problem) throw new BadRequestException(problem);
    set.updatedBy = new Types.ObjectId(actorId);

    try {
      const doc = await this.repo.updateById(tenant, id, set);
      if (!doc) throw new NotFoundException('Subject not found');
      await this.audit.log({
        action: 'subject.updated',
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
    if (!doc) throw new NotFoundException('Subject not found');
    await this.audit.log({
      action: 'subject.archived',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id },
      ...meta,
    });
    return this.toView(doc);
  }

  private toView(s: SubjectDocument) {
    return {
      id: String(s._id),
      programId: String(s.programId),
      termId: String(s.termId),
      code: s.code,
      name: s.name,
      creditHours: s.creditHours,
      kind: s.kind,
      fullMarks: s.fullMarks,
      passMarks: s.passMarks,
      internalMarks: s.internalMarks,
      externalMarks: s.externalMarks,
      status: s.status,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    };
  }
}