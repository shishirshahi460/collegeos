import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { isIsoDate, todayInTimezone } from '@collegeos/calendar';
import { Types } from 'mongoose';
import { ProgramsRepository, SessionsRepository, TermsRepository } from '../academics/academics.repositories';
import type { AcademicSessionDocument } from '../academics/schemas/academic-session.schema';
import type { ProgramDocument } from '../academics/schemas/program.schema';
import type { SectionDocument } from '../academics/schemas/section.schema';
import type { TermDocument } from '../academics/schemas/term.schema';
import { SectionsRepository } from '../academics/structure.repositories';
import { AuditService } from '../audit/audit.service';
import { CollegeSettingsService } from '../college/college-settings.service';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import { CountersRepository } from '../counters/counters.repository';
import { StudentsRepository } from '../students/students.repository';
import {
  CreateEnrollmentDto,
  EndEnrollmentDto,
  ListEnrollmentsDto,
  PromoteEnrollmentDto,
  TransferEnrollmentDto,
  UpdateEnrollmentDto,
} from './dto/enrollment.dto';
import { EnrollmentsRepository } from './enrollments.repository';
import type { EnrollmentDocument } from './schemas/enrollment.schema';

interface Target {
  section: SectionDocument;
  program: ProgramDocument;
  session: AcademicSessionDocument;
  term: TermDocument;
}

const seatKey = (sectionId: Types.ObjectId | string) => `seats:${String(sectionId)}`;

@Injectable()
export class EnrollmentsService {
  constructor(
    private readonly repo: EnrollmentsRepository,
    private readonly students: StudentsRepository,
    private readonly programs: ProgramsRepository,
    private readonly terms: TermsRepository,
    private readonly sessions: SessionsRepository,
    private readonly sections: SectionsRepository,
    private readonly counters: CountersRepository,
    private readonly settings: CollegeSettingsService,
    private readonly audit: AuditService,
  ) {}

  // ---------- enroll ----------
  async enroll(tenant: TenantContext, actorId: string, dto: CreateEnrollmentDto, meta: RequestMeta) {
    const student = await this.students.findById(tenant, dto.studentId);
    if (!student) throw new BadRequestException('Student not found in this college');
    if (student.status !== 'active') throw new BadRequestException('Only an active student can be enrolled');

    const already = await this.repo.findOne(tenant, { studentId: student._id, status: 'active' });
    if (already) throw new ConflictException('This student already has an active enrollment');

    const target = await this.resolveTarget(tenant, dto.sectionId, dto.termId);
    const date = await this.dateOrToday(tenant, dto.enrollmentDate);

    const doc = await this.insertEnrollment(tenant, actorId, target, student._id, {
      rollNumber: dto.rollNumber,
      enrollmentDate: date,
    });
    await this.audit.log({
      action: 'enrollment.created',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id: String(doc._id), studentId: String(student._id), sectionId: String(target.section._id) },
      ...meta,
    });
    return this.viewOne(tenant, doc);
  }

  // ---------- read ----------
  async list(tenant: TenantContext, query: ListEnrollmentsDto) {
    const oid = (value: string) => new Types.ObjectId(value);
    const filter: Record<string, unknown> = {
      ...(query.studentId ? { studentId: oid(query.studentId) } : {}),
      ...(query.sectionId ? { sectionId: oid(query.sectionId) } : {}),
      ...(query.programId ? { programId: oid(query.programId) } : {}),
      ...(query.academicSessionId ? { academicSessionId: oid(query.academicSessionId) } : {}),
      ...(query.termId ? { termId: oid(query.termId) } : {}),
      ...(query.status ? { status: query.status } : {}),
    };
    const [total, rows] = await Promise.all([
      this.repo.count(tenant, filter),
      this.repo.find(tenant, filter, {
        sort: { createdAt: -1, _id: -1 },
        skip: (query.page - 1) * query.limit,
        limit: query.limit,
      }),
    ]);
    return {
      items: await this.toViews(tenant, rows),
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / query.limit)),
      },
    };
  }

  async findOne(tenant: TenantContext, id: string) {
    return this.viewOne(tenant, await this.requireEnrollment(tenant, id));
  }

  // ---------- roll number ----------
  async update(tenant: TenantContext, actorId: string, id: string, dto: UpdateEnrollmentDto, meta: RequestMeta) {
    const current = await this.requireActive(tenant, id);
    try {
      const doc = await this.repo.updateOne(
        tenant,
        { _id: current._id, status: 'active' },
        { rollNumber: dto.rollNumber, updatedBy: new Types.ObjectId(actorId) },
      );
      if (!doc) throw new ConflictException('This enrollment has ended');
      await this.audit.log({
        action: 'enrollment.updated',
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { id, rollNumber: dto.rollNumber },
        ...meta,
      });
      return this.viewOne(tenant, doc);
    } catch (err) {
      throw this.translate(err);
    }
  }

  // ---------- promote: same program, later term ----------
  async promote(tenant: TenantContext, actorId: string, id: string, dto: PromoteEnrollmentDto, meta: RequestMeta) {
    const current = await this.requireActive(tenant, id);
    const oldTerm = await this.terms.findById(tenant, String(current.termId));
    const sectionId = dto.sectionId ?? String(current.sectionId);
    const target = await this.resolveTarget(tenant, sectionId, dto.termId);

    if (String(target.program._id) !== String(current.programId)) {
      throw new BadRequestException('A promotion stays inside the same program. Use a transfer to change program.');
    }
    if (!oldTerm || target.term.order <= oldTerm.order) {
      throw new BadRequestException('The new term must come after the current one');
    }
    const date = await this.dateOrToday(tenant, dto.date);
    this.assertNotBeforeStart(date, current.enrollmentDate);

    const sameSection = String(current.sectionId) === String(target.section._id);
    const rollNumber = dto.rollNumber ?? (sameSection ? current.rollNumber : undefined);
    return this.moveStudent(tenant, actorId, current, target, rollNumber, 'completed', date, undefined, 'enrollment.promoted', meta);
  }

  // ---------- transfer: another section, term or program ----------
  async transfer(tenant: TenantContext, actorId: string, id: string, dto: TransferEnrollmentDto, meta: RequestMeta) {
    const current = await this.requireActive(tenant, id);
    const target = await this.resolveTarget(tenant, dto.sectionId, dto.termId);

    if (String(current.sectionId) === String(target.section._id) && String(current.termId) === String(target.term._id)) {
      throw new BadRequestException('The student is already in this section and term');
    }
    const date = await this.dateOrToday(tenant, dto.date);
    this.assertNotBeforeStart(date, current.enrollmentDate);

    return this.moveStudent(tenant, actorId, current, target, dto.rollNumber, 'transferred', date, dto.reason, 'enrollment.transferred', meta);
  }

  // ---------- end: completed or withdrawn ----------
  async end(tenant: TenantContext, actorId: string, id: string, dto: EndEnrollmentDto, meta: RequestMeta) {
    const current = await this.requireActive(tenant, id);
    const date = await this.dateOrToday(tenant, dto.date);
    this.assertNotBeforeStart(date, current.enrollmentDate);

    const ended = await this.repo.updateOne(
      tenant,
      { _id: current._id, status: 'active' },
      {
        status: dto.status,
        endDate: date,
        ...(dto.reason ? { endReason: dto.reason } : {}),
        updatedBy: new Types.ObjectId(actorId),
      },
    );
    if (!ended) throw new ConflictException('This enrollment has ended');

    await this.counters.release(tenant, seatKey(current.sectionId));
    await this.audit.log({
      action: 'enrollment.ended',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { id, status: dto.status },
      ...meta,
    });
    return this.viewOne(tenant, ended);
  }

  // ---------- internals ----------
  /**
   * Purano enrollment atomic tarika le sakera naya banaune. Naya step fail bhayo bhane purano feri active.
   * Ek section bhitra move garda seat jaadaina; arko section ma jada naya seat claim garera purano release.
   */
  private async moveStudent(
    tenant: TenantContext,
    actorId: string,
    current: EnrollmentDocument,
    target: Target,
    rollNumber: string | undefined,
    endStatus: 'completed' | 'transferred',
    date: string,
    reason: string | undefined,
    action: string,
    meta: RequestMeta,
  ) {
    const updatedBy = new Types.ObjectId(actorId);

    // Atomic: dui palta thichda ek matra le jitchha.
    const ended = await this.repo.updateOne(
      tenant,
      { _id: current._id, status: 'active' },
      { status: endStatus, endDate: date, ...(reason ? { endReason: reason } : {}), updatedBy },
    );
    if (!ended) throw new ConflictException('This enrollment has ended');

    const sameSection = String(current.sectionId) === String(target.section._id);
    try {
      const created = await this.insertEnrollment(
        tenant,
        actorId,
        target,
        current.studentId,
        { rollNumber, enrollmentDate: date, previousEnrollmentId: current._id },
        sameSection,
      );
      if (!sameSection) await this.counters.release(tenant, seatKey(current.sectionId));

      await this.audit.log({
        action,
        actorUserId: actorId,
        collegeId: tenant.collegeId,
        metadata: { from: String(current._id), to: String(created._id), studentId: String(current.studentId) },
        ...meta,
      });
      return await this.viewOne(tenant, created);
    } catch (err) {
      await this.repo.updateOne(
        tenant,
        { _id: current._id, status: endStatus },
        { status: 'active', updatedBy },
        ['endDate', 'endReason'],
      );
      throw err;
    }
  }

  private async insertEnrollment(
    tenant: TenantContext,
    actorId: string,
    target: Target,
    studentId: Types.ObjectId,
    extra: Record<string, unknown>,
    skipSeat = false,
  ): Promise<EnrollmentDocument> {
    const key = seatKey(target.section._id);
    if (!skipSeat) {
      const claimed = await this.counters.claim(tenant, key, target.section.capacity);
      if (!claimed) throw new ConflictException('This section is full');
    }
    try {
      return await this.repo.create(tenant, {
        studentId,
        programId: target.program._id,
        academicSessionId: target.session._id,
        termId: target.term._id,
        sectionId: target.section._id,
        status: 'active',
        createdBy: new Types.ObjectId(actorId),
        updatedBy: new Types.ObjectId(actorId),
        ...extra,
      });
    } catch (err) {
      if (!skipSeat) await this.counters.release(tenant, key);
      throw this.translate(err);
    }
  }

  /** Program ra session section bata nikalne (client ko kura bharosa gardaina); term tyo program ko hunu parcha. */
  private async resolveTarget(tenant: TenantContext, sectionId: string, termId: string): Promise<Target> {
    const section = await this.sections.findById(tenant, sectionId);
    if (!section || section.status !== 'active') throw new BadRequestException('Section not found in this college');

    const [program, session, term] = await Promise.all([
      this.programs.findById(tenant, String(section.programId)),
      this.sessions.findById(tenant, String(section.academicSessionId)),
      this.terms.findById(tenant, termId),
    ]);
    if (!program || program.status !== 'active') throw new BadRequestException('The program of this section is not active');
    if (!session || session.status !== 'active') {
      throw new BadRequestException('The academic session of this section is not active');
    }
    if (!term || term.status !== 'active' || String(term.programId) !== String(program._id)) {
      throw new BadRequestException("Term not found in this section's program");
    }
    return { section, program, session, term };
  }

  private async requireEnrollment(tenant: TenantContext, id: string): Promise<EnrollmentDocument> {
    const doc = await this.repo.findById(tenant, id);
    if (!doc) throw new NotFoundException('Enrollment not found');
    return doc;
  }

  private async requireActive(tenant: TenantContext, id: string): Promise<EnrollmentDocument> {
    const doc = await this.requireEnrollment(tenant, id);
    if (doc.status !== 'active') throw new ConflictException('This enrollment has ended');
    return doc;
  }

  private async dateOrToday(tenant: TenantContext, value?: string): Promise<string> {
    if (value !== undefined) {
      if (!isIsoDate(value)) throw new BadRequestException('The date is not a real date');
      const year = Number(value.slice(0, 4));
      if (year < 1950 || year > 2100) throw new BadRequestException('The date must be between 1950 and 2100');
      return value;
    }
    const { timezone } = await this.settings.forStudents(tenant.collegeId);
    return todayInTimezone(timezone);
  }

  private assertNotBeforeStart(date: string, start: string): void {
    if (date < start) throw new BadRequestException(`The date cannot be before the enrollment start date (${start})`);
  }

  private translate(err: unknown): unknown {
    const e = err as { code?: number; keyPattern?: Record<string, unknown>; message?: string } | null;
    if (e?.code !== 11000) return err;
    const pattern = e.keyPattern ?? {};
    const text = e.message ?? '';
    if ('rollNumber' in pattern || text.includes('rollNumber') || text.includes('unique_roll_per_active_section')) {
      return new ConflictException('This roll number is already used in the section');
    }
    if ('studentId' in pattern || text.includes('one_active_enrollment_per_student')) {
      return new ConflictException('This student already has an active enrollment');
    }
    return new ConflictException('This enrollment conflicts with an existing one');
  }

  private async viewOne(tenant: TenantContext, doc: EnrollmentDocument) {
    return (await this.toViews(tenant, [doc]))[0];
  }

  private async toViews(tenant: TenantContext, rows: EnrollmentDocument[]) {
    const unique = (ids: Types.ObjectId[]) => [...new Map(ids.map((i) => [String(i), i])).values()];
    const [students, programs, sessions, terms, sections] = await Promise.all([
      this.students.find(tenant, { _id: { $in: unique(rows.map((r) => r.studentId)) } }),
      this.programs.find(tenant, { _id: { $in: unique(rows.map((r) => r.programId)) } }),
      this.sessions.find(tenant, { _id: { $in: unique(rows.map((r) => r.academicSessionId)) } }),
      this.terms.find(tenant, { _id: { $in: unique(rows.map((r) => r.termId)) } }),
      this.sections.find(tenant, { _id: { $in: unique(rows.map((r) => r.sectionId)) } }),
    ]);
    const byId = <T extends { _id: Types.ObjectId }>(docs: T[]) => new Map(docs.map((d) => [String(d._id), d]));
    const studentById = byId(students);
    const programById = byId(programs);
    const sessionById = byId(sessions);
    const termById = byId(terms);
    const sectionById = byId(sections);

    return rows.map((e) => {
      const student = studentById.get(String(e.studentId));
      const program = programById.get(String(e.programId));
      const session = sessionById.get(String(e.academicSessionId));
      const term = termById.get(String(e.termId));
      const section = sectionById.get(String(e.sectionId));
      return {
        id: String(e._id),
        status: e.status,
        rollNumber: e.rollNumber,
        enrollmentDate: e.enrollmentDate,
        endDate: e.endDate,
        endReason: e.endReason,
        previousEnrollmentId: e.previousEnrollmentId ? String(e.previousEnrollmentId) : undefined,
        // Student ko basic jankari matra: personal data kahile pani hudaina.
        student: {
          id: String(e.studentId),
          studentCode: student?.studentCode,
          fullName: student ? [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ') : undefined,
        },
        program: { id: String(e.programId), name: program?.name, code: program?.code },
        academicSession: { id: String(e.academicSessionId), name: session?.name, code: session?.code },
        term: { id: String(e.termId), name: term?.name, order: term?.order },
        section: { id: String(e.sectionId), name: section?.name },
        createdAt: e.createdAt,
      };
    });
  }
}