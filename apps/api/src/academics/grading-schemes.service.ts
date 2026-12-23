import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { definedEntries } from '../common/utils/defined-entries';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { ProgramsRepository } from './academics.repositories';
import {
  CreateGradingSchemeDto,
  GradeBandDto,
  ListGradingSchemesDto,
  UpdateGradingSchemeDto,
} from './dto/grading-scheme.dto';
import { scaleProblem, type GradeBandInput } from './grading';
import type { GradingSchemeDocument } from './schemas/grading-scheme.schema';
import { GradingSchemesRepository } from './structure.repositories';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isDuplicate = (err: unknown) => (err as { code?: number }).code === 11000;

const plainBand = (b: GradeBandInput): GradeBandInput => ({
  grade: b.grade,
  minPercent: b.minPercent,
  gradePoint: b.gradePoint,
  ...(b.description ? { description: b.description } : {}),
});

@Injectable()
export class GradingSchemesService {
  constructor(
    private readonly repo: GradingSchemesRepository,
    private readonly programs: ProgramsRepository,
    private readonly audit: AuditService,
  ) {}

  async create(tenant: TenantContext, actorId: string, dto: CreateGradingSchemeDto, meta: RequestMeta) {
    const maxGpa = dto.maxGpa ?? 4;
    const scale = dto.scale.map((b: GradeBandDto) => plainBand(b));
    const problem = scaleProblem(scale, maxGpa);
    if (problem) throw new BadRequestException(problem);

    try {
      const doc = await this.repo.create(tenant, {
        name: dto.name,
        code: dto.code,
        maxGpa,
        passPercent: dto.passPercent ?? 40,
        scale,
        createdBy: new Types.ObjectId(actorId),
        updatedBy: new Types.ObjectId(actorId),
      });
      await this.audit.log({
        action: 'grading_scheme.created',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id: String(doc._id), code: doc.code },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException('A grading scheme with this code already exists');
      throw err;
    }
  }

  async list(tenant: TenantContext, query: ListGradingSchemesDto) {
    const search = query.search ? new RegExp(escapeRegex(query.search), 'i') : null;
    const filter: Record<string, unknown> = {
      ...(query.status ? { status: query.status } : {}),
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
    if (!doc) throw new NotFoundException('Grading scheme not found');
    return this.toView(doc);
  }

  async update(
    tenant: TenantContext,
    actorId: string,
    id: string,
    dto: UpdateGradingSchemeDto,
    meta: RequestMeta,
  ) {
    const existing = await this.repo.findById(tenant, id);
    if (!existing) throw new NotFoundException('Grading scheme not found');

    const set = definedEntries(dto);
    if (Object.keys(set).length === 0) throw new BadRequestException('Nothing to update');
    if (dto.scale) set.scale = dto.scale.map((b: GradeBandDto) => plainBand(b));

    const scale = (set.scale as GradeBandInput[] | undefined) ?? existing.scale.map((b) => plainBand(b));
    const maxGpa = (set.maxGpa as number | undefined) ?? existing.maxGpa;
    const problem = scaleProblem(scale, maxGpa);
    if (problem) throw new BadRequestException(problem);
    set.updatedBy = new Types.ObjectId(actorId);

    try {
      const doc = await this.repo.updateById(tenant, id, set);
      if (!doc) throw new NotFoundException('Grading scheme not found');
      await this.audit.log({
        action: 'grading_scheme.updated',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id, fields: Object.keys(set).filter((k) => k !== 'updatedBy') },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException('A grading scheme with this code already exists');
      throw err;
    }
  }

  async archive(tenant: TenantContext, actorId: string, id: string, meta: RequestMeta) {
    const existing = await this.repo.findById(tenant, id);
    if (!existing) throw new NotFoundException('Grading scheme not found');

    const inUse = await this.programs.count(tenant, { gradingSchemeId: existing._id, status: 'active' });
    if (inUse > 0) {
      throw new ConflictException(`This grading scheme is used by ${inUse} active program(s)`);
    }

    const doc = await this.repo.updateById(tenant, id, {
      status: 'archived',
      updatedBy: new Types.ObjectId(actorId),
    });
    if (!doc) throw new NotFoundException('Grading scheme not found');
    await this.audit.log({
      action: 'grading_scheme.archived',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id },
      ...meta,
    });
    return this.toView(doc);
  }

  /** Program ma scheme lagaune (ya null le hatauney). Duitai isi college ko hunu parcha. */
  async assignToProgram(
    tenant: TenantContext,
    actorId: string,
    programId: string,
    gradingSchemeId: string | null,
    meta: RequestMeta,
  ) {
    const program = await this.programs.findById(tenant, programId);
    if (!program) throw new NotFoundException('Program not found');

    let value: Types.ObjectId | null = null;
    if (gradingSchemeId !== null) {
      const scheme = await this.repo.findById(tenant, gradingSchemeId);
      if (!scheme || scheme.status !== 'active') {
        throw new BadRequestException('Grading scheme not found in this college');
      }
      value = scheme._id;
    }

    const doc = await this.programs.updateById(tenant, programId, {
      gradingSchemeId: value,
      updatedBy: new Types.ObjectId(actorId),
    });
    if (!doc) throw new NotFoundException('Program not found');

    await this.audit.log({
      action: 'program.grading_scheme_set',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { programId, gradingSchemeId },
      ...meta,
    });
    return { id: String(doc._id), gradingSchemeId: doc.gradingSchemeId ? String(doc.gradingSchemeId) : null };
  }

  private toView(s: GradingSchemeDocument) {
    return {
      id: String(s._id),
      name: s.name,
      code: s.code,
      maxGpa: s.maxGpa,
      passPercent: s.passPercent,
      scale: [...s.scale]
        .sort((a, b) => b.minPercent - a.minPercent)
        .map((b) => ({
          grade: b.grade,
          minPercent: b.minPercent,
          gradePoint: b.gradePoint,
          description: b.description,
        })),
      status: s.status,
      createdAt: s.createdAt,
      updatedAt: s.updatedAt,
    };
  }
}