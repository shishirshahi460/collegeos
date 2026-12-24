import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { College } from '../colleges/schemas/college.schema';
import { RolesService } from './roles.service';

/**
 * System role (Owner, Admin...) ko permission code ko preset sanga milaunchha. Naya permission thapepachhi
 * purano college ko role ma pani aaucha. Idempotent. Dherai college bhayepachhi migration job ma sarnuparchha.
 */
@Injectable()
export class RolesSyncService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RolesSyncService.name);

  constructor(
    @InjectModel(College.name) private readonly colleges: Model<College>,
    private readonly roles: RolesService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const count = await this.syncAll();
      if (count > 0) this.logger.log(`System roles synced for ${count} college(s)`);
    } catch (err) {
      this.logger.error(`System role sync failed: ${String(err)}`);
    }
  }

  async syncAll(): Promise<number> {
    const rows = await this.colleges.find({}).select('_id').exec();
    for (const row of rows) await this.roles.ensureDefaultRoles(String(row._id));
    return rows.length;
  }
}