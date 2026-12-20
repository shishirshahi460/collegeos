import { ConflictException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { UsersService } from '../users/users.service';
import { MembershipDocument, Membership } from './schemas/membership.schema';
import { RolesService } from './roles.service';

@Injectable()
export class MembershipsService {
  constructor(
    @InjectModel(Membership.name) private readonly model: Model<Membership>,
    private readonly users: UsersService,
    private readonly roles: RolesService,
  ) {}

  findActive(userId: string, collegeId: string): Promise<MembershipDocument | null> {
    return this.model
      .findOne({
        userId: new Types.ObjectId(userId),
        collegeId: new Types.ObjectId(collegeId),
        status: 'active',
      })
      .exec();
  }

  async add(
    collegeId: string,
    userId: string,
    roleIds: Types.ObjectId[],
    invitedBy?: string,
  ): Promise<MembershipDocument> {
    try {
      return await this.model.create({
        collegeId: new Types.ObjectId(collegeId),
        userId: new Types.ObjectId(userId),
        roleIds,
        invitedBy: invitedBy ? new Types.ObjectId(invitedBy) : undefined,
      });
    } catch (err) {
      if ((err as { code?: number }).code === 11000) {
        throw new ConflictException('This user is already a member of this college');
      }
      throw err;
    }
  }

  async listMembers(collegeId: string, page: number, limit: number) {
    const filter = { collegeId: new Types.ObjectId(collegeId) };
    const [total, rows, roles] = await Promise.all([
      this.model.countDocuments(filter).exec(),
      this.model
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .exec(),
      this.roles.list(collegeId),
    ]);

    const users = await this.users.findManyByIds(rows.map((m) => String(m.userId)));
    const userById = new Map(users.map((u) => [String(u._id), u]));
    const roleById = new Map(roles.map((r) => [String(r._id), r]));

    return {
      items: rows.map((m) => {
        const user = userById.get(String(m.userId));
        return {
          id: String(m._id),
          userId: String(m.userId),
          fullName: user?.fullName,
          email: user?.email,
          status: m.status,
          roles: m.roleIds
            .map((id) => roleById.get(String(id)))
            .filter((r): r is NonNullable<typeof r> => !!r)
            .map((r) => ({ id: String(r._id), key: r.key, name: r.name })),
        };
      }),
      meta: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    };
  }
}