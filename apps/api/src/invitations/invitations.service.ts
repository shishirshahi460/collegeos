import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { createHash, randomBytes } from 'crypto';
import { Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import { PasswordService } from '../auth/password.service';
import { College } from '../colleges/schemas/college.schema';
import type { TenantContext } from '../common/types/authed-request';
import type { RequestMeta } from '../common/types/request-meta';
import type { Env } from '../config/env';
import { MailService } from '../mail/mail.service';
import { PlatformUsersService } from '../platform-users/platform-users.service';
import { MembershipsService } from '../tenancy/memberships.service';
import { RolesService } from '../tenancy/roles.service';
import { UsersService } from '../users/users.service';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { InvitationsRepository } from './invitations.repository';
import { Invitation, InvitationDocument } from './schemas/invitation.schema';

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const OBJECT_ID = /^[a-f0-9]{24}$/i;
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');

export type Inviter =
  | { kind: 'platform'; id: string }
  | { kind: 'college'; id: string; permissions: string[] };

@Injectable()
export class InvitationsService {
  constructor(
    @InjectModel(Invitation.name) private readonly model: Model<Invitation>,
    @InjectModel(College.name) private readonly colleges: Model<College>,
    private readonly repo: InvitationsRepository,
    private readonly roles: RolesService,
    private readonly memberships: MembershipsService,
    private readonly users: UsersService,
    private readonly platformUsers: PlatformUsersService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  // ---------- invite ----------
  async inviteAsPlatform(
    collegeId: string,
    input: { email: string; roleKey: string },
    actorId: string,
    meta: RequestMeta,
  ) {
    const admin = await this.platformUsers.findById(actorId);
    if (!admin || admin.status !== 'active' || admin.role !== 'super_admin') {
      throw new ForbiddenException('Only a platform super admin can do this');
    }
    if (!OBJECT_ID.test(collegeId)) throw new NotFoundException('College not found');
    return this.invite(collegeId, input, { kind: 'platform', id: actorId }, meta);
  }

  async invite(
    collegeId: string,
    input: { email: string; roleKey: string },
    inviter: Inviter,
    meta: RequestMeta,
  ) {
    const college = await this.colleges.findById(collegeId).select('name subdomain status').exec();
    if (!college) throw new NotFoundException('College not found');
    if (college.status !== 'active') throw new BadRequestException('College is not active');

    await this.roles.ensureDefaultRoles(collegeId);
    const role = await this.roles.findByKey(collegeId, input.roleKey);
    if (!role || role.status !== 'active') throw new BadRequestException('Unknown role');

    // Aafnu bhanda badhi permission bhako role dina milena (privilege escalation).
    if (inviter.kind === 'college') {
      const mine = new Set(inviter.permissions);
      if (!role.permissions.every((p) => mine.has(p))) {
        throw new ForbiddenException('You cannot assign a role with more permissions than your own');
      }
    }

    const existing = await this.users.findByEmail(input.email);
    if (existing && (await this.memberships.findActive(String(existing._id), collegeId))) {
      throw new ConflictException('This user is already a member of this college');
    }

    // Raw model: collegeId explicit scope ma chha. Token bata lookup garne ThaU yehi matra ho.
    const cid = new Types.ObjectId(collegeId);
    await this.model.deleteMany({ collegeId: cid, email: input.email, usedAt: { $exists: false } });

    const token = randomBytes(32).toString('base64url');
    const invitation = await this.model.create({
      collegeId: cid,
      email: input.email,
      roleId: role._id,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
      invitedBy: new Types.ObjectId(inviter.id),
    });

    await this.mail.send(
      input.email,
      `You are invited to ${college.name} on CollegeOS`,
      `You have been invited as ${role.name}. Accept within 7 days:\n${this.inviteLink(college.subdomain, token)}`,
    );
    await this.audit.log({
      action: 'invitation.created',
      actorUserId: inviter.id,
      collegeId,
      metadata: { email: input.email, roleKey: input.roleKey },
      ...meta,
    });

    return {
      id: String(invitation._id),
      email: invitation.email,
      role: { key: role.key, name: role.name },
      expiresAt: invitation.expiresAt,
    };
  }

  // ---------- tenant: list, revoke ----------
  async list(tenant: TenantContext, page: number, limit: number) {
    const filter = { usedAt: { $exists: false }, expiresAt: { $gt: new Date() } };
    const [total, rows, roles] = await Promise.all([
      this.repo.count(tenant, filter),
      this.repo.find(tenant, filter, { sort: { createdAt: -1 }, skip: (page - 1) * limit, limit }),
      this.roles.list(tenant.collegeId),
    ]);
    const roleById = new Map(roles.map((r) => [String(r._id), r]));

    return {
      items: rows.map((i) => ({
        id: String(i._id),
        email: i.email,
        role: { key: roleById.get(String(i.roleId))?.key, name: roleById.get(String(i.roleId))?.name },
        expiresAt: i.expiresAt,
        createdAt: i.createdAt,
      })),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }

  async revoke(tenant: TenantContext, id: string, actorId: string, meta: RequestMeta) {
    const invitation = await this.repo.findById(tenant, id);
    if (!invitation || invitation.usedAt) throw new NotFoundException('Invitation not found');
    await this.repo.deleteById(tenant, id);
    await this.audit.log({
      action: 'invitation.revoked',
      actorUserId: actorId,
      collegeId: tenant.collegeId,
      metadata: { email: invitation.email },
      ...meta,
    });
  }

  // ---------- public: preview, accept ----------
  async preview(token: string) {
    const invitation = await this.findPending(token);
    const { college, role } = await this.loadTarget(invitation);
    const user = await this.users.findByEmail(invitation.email);
    return {
      college: { name: college.name, subdomain: college.subdomain },
      email: invitation.email,
      roleName: role.name,
      hasAccount: !!user,
    };
  }

  async accept(dto: AcceptInvitationDto, meta: RequestMeta) {
    // Atomic: token ek palta matra claim hunchha.
    const claimed = await this.model
      .findOneAndUpdate(
        { tokenHash: sha256(dto.token), usedAt: { $exists: false }, expiresAt: { $gt: new Date() } },
        { $set: { usedAt: new Date() } },
      )
      .exec();
    if (!claimed) throw new BadRequestException('This invitation is invalid or has expired');

    try {
      return await this.complete(claimed, dto, meta);
    } catch (err) {
      // Kehi galat bhayo (jastai galat password): token feri use garna milne banaune.
      await this.model.updateOne({ _id: claimed._id }, { $unset: { usedAt: 1 } });
      throw err;
    }
  }

  // ---------- helpers ----------
  private async complete(invitation: InvitationDocument, dto: AcceptInvitationDto, meta: RequestMeta) {
    const { college, role } = await this.loadTarget(invitation, true);
    const collegeId = String(invitation.collegeId);

    let userId: string;
    let createdAccount = false;
    const existing = await this.users.findByEmailWithPassword(invitation.email);

    if (existing) {
      if (existing.lockedUntil && existing.lockedUntil > new Date()) {
        throw new HttpException('Too many failed attempts. Try again later.', HttpStatus.TOO_MANY_REQUESTS);
      }
      const ok = await this.passwords.verify(existing.passwordHash, dto.password);
      if (!ok || existing.status !== 'active') {
        if (!ok) await this.users.recordLoginFailure(String(existing._id));
        throw new UnauthorizedException('Incorrect password');
      }
      userId = String(existing._id);
    } else {
      if (!dto.fullName) throw new BadRequestException('Your name is required to create an account');
      const created = await this.users.create({
        fullName: dto.fullName,
        email: invitation.email,
        passwordHash: await this.passwords.hash(dto.password),
      });
      userId = String(created._id);
      createdAccount = true;
    }

    await this.memberships.add(
      collegeId,
      userId,
      [role._id],
      invitation.invitedBy ? String(invitation.invitedBy) : undefined,
    );
    await this.audit.log({
      action: 'invitation.accepted',
      actorUserId: userId,
      collegeId,
      metadata: { createdAccount, roleKey: role.key },
      ...meta,
    });

    return {
      college: { name: college.name, subdomain: college.subdomain },
      email: invitation.email,
      createdAccount,
    };
  }

  private async findPending(token: string): Promise<InvitationDocument> {
    const invitation = await this.model
      .findOne({ tokenHash: sha256(token), usedAt: { $exists: false }, expiresAt: { $gt: new Date() } })
      .exec();
    if (!invitation) throw new NotFoundException('This invitation is invalid or has expired');
    return invitation;
  }

  private async loadTarget(invitation: InvitationDocument, asBadRequest = false) {
    const fail = (message: string) =>
      asBadRequest ? new BadRequestException(message) : new NotFoundException(message);

    const college = await this.colleges.findById(invitation.collegeId).select('name subdomain status').exec();
    if (!college || college.status !== 'active') throw fail('This college is not accepting members right now');

    const [role] = await this.roles.findActiveByIds(String(invitation.collegeId), [invitation.roleId]);
    if (!role) throw fail('The invited role is no longer available');
    return { college, role };
  }

  private inviteLink(slug: string, token: string): string {
    const url = new URL(this.config.get('FRONTEND_URL', { infer: true }));
    url.hostname = `${slug}.${this.config.get('APP_BASE_DOMAIN', { infer: true })}`;
    url.pathname = '/accept-invite';
    url.search = `?token=${token}`;
    return url.toString();
  }
}