import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TenantRepository } from '../common/tenancy/tenant.repository';
import type { TenantContext } from '../common/types/authed-request';
import { Counter } from './schemas/counter.schema';

@Injectable()
export class CountersRepository extends TenantRepository<Counter> {
  constructor(@InjectModel(Counter.name) model: Model<Counter>) {
    super(model);
  }

  /** Atomic: ek palta ma dherai request aayepani pratyek le alag number paucha. */
  async next(tenant: TenantContext, key: string): Promise<number> {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const doc = await this.model
          .findOneAndUpdate(
            this.scoped(tenant, { key }) as never,
            { $inc: { seq: 1 } } as never,
            { upsert: true, returnDocument: 'after' },
          )
          .exec();
        if (doc) return doc.seq;
      } catch (err) {
        // Pahilo palta ko upsert ek sath huda ek jana ko unique index error aauna sakchha: feri try.
        if ((err as { code?: number }).code !== 11000) throw err;
      }
    }
    throw new Error('Could not allocate a sequence number');
  }
}