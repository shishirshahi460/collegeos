import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { DepartmentsRepository } from './departments.repository';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { ListDepartmentsDto } from './dto/list-departments.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';
import type { Department } from './schemas/department.schema';

type DepartmentLike = Pick<
  Department,
  'name' | 'code' | 'description' | 'status' | 'createdAt' | 'updatedAt'
> & { _id: Types.ObjectId };

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isDuplicate = (err: unknown) => (err as { code?: number }).code === 11000;

@Injectable()
export class DepartmentsService {
  constructor(
    private readonly repo: DepartmentsRepository,
    private readonly audit: AuditService,
  ) {}

  async create(tenant: TenantContext, actorId: string, dto: CreateDepartmentDto, meta: RequestMeta) {
    try {
      const doc = await this.repo.create(tenant, {
        name: dto.name,
        code: dto.code,
        description: dto.description,
        createdBy: new Types.ObjectId(actorId),
        updatedBy: new Types.ObjectId(actorId),
      });
      await this.audit.log({
        action: 'department.created',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id: String(doc._id), code: doc.code },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException('A department with this code already exists');
      throw err;
    }
  }

  async list(tenant: TenantContext, query: ListDepartmentsDto) {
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
      items: rows.map((d) => this.toView(d)),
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
    if (!doc) throw new NotFoundException('Department not found');
    return this.toView(doc);
  }

  async update(
    tenant: TenantContext,
    actorId: string,
    id: string,
    dto: UpdateDepartmentDto,
    meta: RequestMeta,
  ) {
    const set: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(dto)) if (value !== undefined) set[key] = value;
    if (Object.keys(set).length === 0) throw new BadRequestException('Nothing to update');
    set.updatedBy = new Types.ObjectId(actorId);

    try {
      const doc = await this.repo.updateById(tenant, id, set);
      if (!doc) throw new NotFoundException('Department not found');
      await this.audit.log({
        action: 'department.updated',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id, fields: Object.keys(set).filter((k) => k !== 'updatedBy') },
        ...meta,
      });
      return this.toView(doc);
    } catch (err) {
      if (isDuplicate(err)) throw new ConflictException('A department with this code already exists');
      throw err;
    }
  }

  /** Hard delete haina: archive (soft delete). */
  async archive(tenant: TenantContext, actorId: string, id: string, meta: RequestMeta) {
    const doc = await this.repo.updateById(tenant, id, {
      status: 'archived',
      updatedBy: new Types.ObjectId(actorId),
    });
    if (!doc) throw new NotFoundException('Department not found');
    await this.audit.log({
      action: 'department.archived',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id },
      ...meta,
    });
    return this.toView(doc);
  }

  private toView(d: DepartmentLike) {
    return {
      id: String(d._id),
      name: d.name,
      code: d.code,
      description: d.description,
      status: d.status,
      createdAt: d.createdAt,
      updatedAt: d.updatedAt,
    };
  }
}