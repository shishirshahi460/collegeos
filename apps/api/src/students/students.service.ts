import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { adToBs, isInSupportedAdRange, isIsoDate, todayInTimezone } from '@collegeos/calendar';
import { Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { CollegeSettingsService, type StudentSettings } from '../college/college-settings.service';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { definedEntries } from '../common/utils/defined-entries';
import { counterKey, renderCode } from '../common/utils/student-code';
import { CountersRepository } from '../counters/counters.repository';
import {
  CreateGuardianDto,
  CreateStudentDto,
  ListStudentsDto,
  PERSONAL_FIELDS,
  UpdateGuardianDto,
  UpdateStudentDto,
} from './dto/student.dto';
import type { Guardian, StudentAddress, StudentDocument, StudentStatus } from './schemas/student.schema';
import { StudentsRepository } from './students.repository';
import { EnrollmentsRepository } from '../enrollments/enrollments.repository';

export interface Viewer {
  /** students.personal.view bhako ho ki. */
  personal: boolean;
}

const MAX_GUARDIANS = 4;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isDuplicate = (err: unknown) => (err as { code?: number }).code === 11000;

type PlainGuardian = {
  _id: Types.ObjectId;
  fullName: string;
  relation: Guardian['relation'];
  phone?: string;
  email?: string;
  occupation?: string;
  address?: StudentAddress;
  isPrimary: boolean;
};

@Injectable()
export class StudentsService {
  constructor(
    private readonly repo: StudentsRepository,
    private readonly counters: CountersRepository,
    private readonly settings: CollegeSettingsService,
    private readonly enrollments: EnrollmentsRepository,
    private readonly audit: AuditService,
  ) {}

  // ---------- students ----------
  async create(tenant: TenantContext, actorId: string, dto: CreateStudentDto, viewer: Viewer, meta: RequestMeta) {
    this.assertPersonalAccess(dto, viewer);

    const settings = await this.settings.forStudents(tenant.collegeId);
    const today = todayInTimezone(settings.timezone);
    const admissionDate = dto.admissionDate ?? today;
    this.assertAdmissionDate(admissionDate);
    this.assertBirthDate(dto.dateOfBirth, today);

    const doc = await this.createWithCode(tenant, settings, admissionDate, {
      firstName: dto.firstName,
      middleName: dto.middleName || undefined,
      lastName: dto.lastName,
      dateOfBirth: dto.dateOfBirth,
      gender: dto.gender,
      phone: dto.phone,
      email: dto.email,
      permanentAddress: dto.permanentAddress ? definedEntries(dto.permanentAddress) : undefined,
      temporaryAddress: dto.temporaryAddress ? definedEntries(dto.temporaryAddress) : undefined,
      createdBy: new Types.ObjectId(actorId),
      updatedBy: new Types.ObjectId(actorId),
    });

    await this.audit.log({
      action: 'student.created',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id: String(doc._id), studentCode: doc.studentCode },
      ...meta,
    });
    return this.toView(doc, viewer);
  }

  async list(tenant: TenantContext, query: ListStudentsDto, viewer: Viewer) {
    const terms = (query.search ?? '').split(/\s+/).filter(Boolean).slice(0, 5);
    // Personal permission nabhako le phone/email le khojna paudaina (nabhane tyo data ko pata lagchha).
    const fields = viewer.personal
      ? ['firstName', 'middleName', 'lastName', 'studentCode', 'phone', 'email']
      : ['firstName', 'middleName', 'lastName', 'studentCode'];
    const and = terms.map((term) => {
      const rx = new RegExp(escapeRegex(term), 'i');
      return { $or: fields.map((field) => ({ [field]: rx })) };
    });

    const filter: Record<string, unknown> = {
      ...(query.status ? { status: query.status } : {}),
      ...(and.length > 0 ? { $and: and } : {}),
    };

    const [total, rows] = await Promise.all([
      this.repo.count(tenant, filter),
      this.repo.find(tenant, filter, {
        sort: { lastName: 1, firstName: 1 },
        skip: (query.page - 1) * query.limit,
        limit: query.limit,
      }),
    ]);

    return {
      // List ma personal data kahile pani hudaina.
      items: rows.map((s) => this.toView(s, { personal: false })),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async findOne(tenant: TenantContext, id: string, viewer: Viewer) {
    return this.toView(await this.require(tenant, id), viewer);
  }

  async update(
    tenant: TenantContext,
    actorId: string,
    id: string,
    dto: UpdateStudentDto,
    viewer: Viewer,
    meta: RequestMeta,
  ) {
    this.assertPersonalAccess(dto, viewer);

    const set = definedEntries(dto);
    if (Object.keys(set).length === 0) throw new BadRequestException('Nothing to update');

    if (set.admissionDate !== undefined || set.dateOfBirth !== undefined) {
      const settings = await this.settings.forStudents(tenant.collegeId);
      const today = todayInTimezone(settings.timezone);
      if (typeof set.admissionDate === 'string') this.assertAdmissionDate(set.admissionDate);
      if (typeof set.dateOfBirth === 'string') this.assertBirthDate(set.dateOfBirth, today);
    }
    if (dto.permanentAddress) set.permanentAddress = definedEntries(dto.permanentAddress);
    if (dto.temporaryAddress) set.temporaryAddress = definedEntries(dto.temporaryAddress);
    set.updatedBy = new Types.ObjectId(actorId);

    const doc = await this.repo.updateById(tenant, id, set);
    if (!doc) throw new NotFoundException('Student not found');

    await this.audit.log({
      action: 'student.updated',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id, fields: Object.keys(set).filter((k) => k !== 'updatedBy') },
      ...meta,
    });
    return this.toView(doc, viewer);
  }

  async setStatus(
    tenant: TenantContext,
    actorId: string,
    id: string,
    status: 'active' | 'graduated' | 'withdrawn',
    viewer: Viewer,
    meta: RequestMeta,
  ) {
    const current = await this.require(tenant, id);
    if (current.status === 'archived') throw new ConflictException('An archived student cannot change status');
    if (status !== 'active') await this.assertNoActiveEnrollment(tenant, id);

    const doc = await this.repo.updateById(tenant, id, { status, updatedBy: new Types.ObjectId(actorId) });
    if (!doc) throw new NotFoundException('Student not found');
    await this.audit.log({
      action: 'student.status_changed',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id, from: current.status, to: status },
      ...meta,
    });
    return this.toView(doc, viewer);
  }

  async archive(tenant: TenantContext, actorId: string, id: string, viewer: Viewer, meta: RequestMeta) {
    const current = await this.require(tenant, id);
    if (current.status === 'archived') throw new ConflictException('This student is already archived');
    await this.assertNoActiveEnrollment(tenant, id);

    const doc = await this.repo.updateById(tenant, id, {
      status: 'archived' satisfies StudentStatus,
      updatedBy: new Types.ObjectId(actorId),
    });
    if (!doc) throw new NotFoundException('Student not found');
    await this.audit.log({
      action: 'student.archived',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id, studentCode: doc.studentCode },
      ...meta,
    });
    return this.toView(doc, viewer);
  }

  // ---------- guardians ----------
  async addGuardian(tenant: TenantContext, actorId: string, studentId: string, dto: CreateGuardianDto, meta: RequestMeta) {
    const student = await this.require(tenant, studentId);
    const list = this.plainGuardians(student);
    if (list.length >= MAX_GUARDIANS) {
      throw new ConflictException(`A student can have at most ${MAX_GUARDIANS} guardians`);
    }
    this.assertContact(dto.phone, dto.email);

    const entry: PlainGuardian = {
      _id: new Types.ObjectId(),
      fullName: dto.fullName,
      relation: dto.relation,
      phone: dto.phone,
      email: dto.email,
      occupation: dto.occupation,
      address: dto.address ? definedEntries(dto.address) : undefined,
      isPrimary: dto.isPrimary ?? list.length === 0,
    };
    const saved = await this.saveGuardians(tenant, actorId, studentId, [...list, entry], entry.isPrimary ? entry._id : null);
    await this.audit.log({
      action: 'student.guardian_added',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { studentId, guardianId: String(entry._id) },
      ...meta,
    });
    return this.toView(saved, { personal: true });
  }

  async updateGuardian(
    tenant: TenantContext,
    actorId: string,
    studentId: string,
    guardianId: string,
    dto: UpdateGuardianDto,
    meta: RequestMeta,
  ) {
    const student = await this.require(tenant, studentId);
    const list = this.plainGuardians(student);
    const index = list.findIndex((g) => String(g._id) === guardianId);
    if (index < 0) throw new NotFoundException('Guardian not found');

    const changes = definedEntries(dto);
    if (Object.keys(changes).length === 0) throw new BadRequestException('Nothing to update');
    const merged: PlainGuardian = {
      ...list[index],
      ...changes,
      address: dto.address ? definedEntries(dto.address) : list[index].address,
    };
    this.assertContact(merged.phone, merged.email);

    const next = list.map((g, i) => (i === index ? merged : g));
    const saved = await this.saveGuardians(tenant, actorId, studentId, next, dto.isPrimary === true ? merged._id : null);
    await this.audit.log({
      action: 'student.guardian_updated',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { studentId, guardianId, fields: Object.keys(changes) },
      ...meta,
    });
    return this.toView(saved, { personal: true });
  }

  async removeGuardian(tenant: TenantContext, actorId: string, studentId: string, guardianId: string, meta: RequestMeta) {
    const student = await this.require(tenant, studentId);
    const list = this.plainGuardians(student);
    if (!list.some((g) => String(g._id) === guardianId)) throw new NotFoundException('Guardian not found');

    const saved = await this.saveGuardians(
      tenant,
      actorId,
      studentId,
      list.filter((g) => String(g._id) !== guardianId),
      null,
    );
    await this.audit.log({
      action: 'student.guardian_removed',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { studentId, guardianId },
      ...meta,
    });
    return this.toView(saved, { personal: true });
  }

  // ---------- helpers ----------
  /** Active enrollment bhako student graduate/withdraw/archive garna mildaina. */
  private async assertNoActiveEnrollment(tenant: TenantContext, studentId: string): Promise<void> {
    const active = await this.enrollments.count(tenant, {
      studentId: new Types.ObjectId(studentId),
      status: 'active',
    });
    if (active > 0) throw new ConflictException("End the student's active enrollment first");
  }

  private async require(tenant: TenantContext, id: string): Promise<StudentDocument> {
    const doc = await this.repo.findById(tenant, id);
    if (!doc) throw new NotFoundException('Student not found');
    return doc;
  }

  private assertPersonalAccess(dto: object, viewer: Viewer): void {
    if (viewer.personal) return;
    const body = dto as Record<string, unknown>;
    if (PERSONAL_FIELDS.some((field) => body[field] !== undefined)) {
      throw new ForbiddenException('You are not allowed to view or change personal details');
    }
  }

  private assertAdmissionDate(value: string): void {
    if (!isIsoDate(value)) throw new BadRequestException('admissionDate is not a real date');
    const year = Number(value.slice(0, 4));
    if (year < 1950 || year > 2100) throw new BadRequestException('admissionDate must be between 1950 and 2100');
  }

  private assertBirthDate(value: string | undefined, today: string): void {
    if (value === undefined) return;
    if (!isIsoDate(value)) throw new BadRequestException('dateOfBirth is not a real date');
    if (Number(value.slice(0, 4)) < 1900) throw new BadRequestException('dateOfBirth must be 1900 or later');
    if (value > today) throw new BadRequestException('dateOfBirth cannot be in the future');
  }

  private assertContact(phone?: string, email?: string): void {
    if (!phone && !email) throw new BadRequestException('Give a phone number or an email for this guardian');
  }

  private plainGuardians(student: StudentDocument): PlainGuardian[] {
    return student.toObject().guardians.map((g) => ({
      _id: g._id as Types.ObjectId,
      fullName: g.fullName,
      relation: g.relation,
      phone: g.phone,
      email: g.email,
      occupation: g.occupation,
      address: g.address,
      isPrimary: g.isPrimary,
    }));
  }

  /** Ek matra primary: naya primary chhaneko bhae aru hataune, kunai chhaina bhane pahilo lai primary banaune. */
  private async saveGuardians(
    tenant: TenantContext,
    actorId: string,
    studentId: string,
    list: PlainGuardian[],
    makePrimary: Types.ObjectId | null,
  ): Promise<StudentDocument> {
    let next = list;
    if (makePrimary) {
      next = next.map((g) => ({ ...g, isPrimary: String(g._id) === String(makePrimary) }));
    } else if (next.length > 0 && !next.some((g) => g.isPrimary)) {
      next = next.map((g, i) => ({ ...g, isPrimary: i === 0 }));
    }
    const doc = await this.repo.updateById(tenant, studentId, {
      guardians: next,
      updatedBy: new Types.ObjectId(actorId),
    });
    if (!doc) throw new NotFoundException('Student not found');
    return doc;
  }

  private async createWithCode(
    tenant: TenantContext,
    settings: StudentSettings,
    admissionDate: string,
    body: Record<string, unknown>,
  ): Promise<StudentDocument> {
    const adYear = Number(admissionDate.slice(0, 4));
    const bsYear = isInSupportedAdRange(admissionDate) ? adToBs(admissionDate).year : adYear;
    const ctx = { prefix: settings.prefix, adYear, bsYear };
    const key = counterKey(settings.pattern, ctx);

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const seq = await this.counters.next(tenant, key);
      const studentCode = renderCode(settings.pattern, ctx, seq);
      try {
        return await this.repo.create(tenant, { ...body, studentCode, admissionDate });
      } catch (err) {
        if (!isDuplicate(err)) throw err;
      }
    }
    throw new ConflictException('Could not generate a unique student code. Please try again.');
  }

  private addressView(a?: StudentAddress) {
    if (!a) return undefined;
    return {
      province: a.province,
      district: a.district,
      municipality: a.municipality,
      ward: a.ward,
      street: a.street,
    };
  }

  private toView(s: StudentDocument, viewer: Viewer) {
    const basic = {
      id: String(s._id),
      studentCode: s.studentCode,
      firstName: s.firstName,
      middleName: s.middleName,
      lastName: s.lastName,
      fullName: [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' '),
      admissionDate: s.admissionDate,
      status: s.status,
      createdAt: s.createdAt,
    };
    if (!viewer.personal) return basic;
    return {
      ...basic,
      dateOfBirth: s.dateOfBirth,
      gender: s.gender,
      phone: s.phone,
      email: s.email,
      permanentAddress: this.addressView(s.permanentAddress),
      temporaryAddress: this.addressView(s.temporaryAddress),
      guardians: s.guardians.map((g) => ({
        id: String(g._id),
        fullName: g.fullName,
        relation: g.relation,
        phone: g.phone,
        email: g.email,
        occupation: g.occupation,
        address: this.addressView(g.address),
        isPrimary: g.isPrimary,
      })),
    };
  }
}