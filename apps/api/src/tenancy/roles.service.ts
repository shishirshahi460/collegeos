import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { ROLE_PRESETS } from '@collegeos/permissions';
import { Role, RoleDocument } from './schemas/role.schema';

@Injectable()
export class RolesService {
  constructor(@InjectModel(Role.name) private readonly model: Model<Role>) {}

  /** Idempotent: system role haru college ma banaucha ra preset anusar permission sync garchha. */
  async ensureDefaultRoles(collegeId: string): Promise<void> {
    const cid = new Types.ObjectId(collegeId);
    await Promise.all(
      ROLE_PRESETS.map((p) =>
        this.model.updateOne(
          { collegeId: cid, key: p.key },
          {
            $set: {
              name: p.name,
              description: p.description,
              permissions: [...p.permissions],
              isSystem: true,
            },
            $setOnInsert: { status: 'active' },
          },
          { upsert: true },
        ),
      ),
    );
  }

  findByKey(collegeId: string, key: string): Promise<RoleDocument | null> {
    return this.model.findOne({ collegeId: new Types.ObjectId(collegeId), key }).exec();
  }

  list(collegeId: string): Promise<RoleDocument[]> {
    return this.model
      .find({ collegeId: new Types.ObjectId(collegeId) })
      .sort({ isSystem: -1, name: 1 })
      .exec();
  }

  /** Tenant ko role matra: collegeId filter sadhai lagchha. */
  findActiveByIds(collegeId: string, ids: Types.ObjectId[]): Promise<RoleDocument[]> {
    return this.model
      .find({ _id: { $in: ids }, collegeId: new Types.ObjectId(collegeId), status: 'active' })
      .exec();
  }
}