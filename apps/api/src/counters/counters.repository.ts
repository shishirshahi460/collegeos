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

  /**
   * Seat jasto limit bhako counter, atomic. false = limit pugisakyo. limit nadiyo bhane sadhai +1.
   * Counter pahilo palta banaudai gareko dui request ko race (11000) lai feri try garera milaunchha.
   */
  async claim(tenant: TenantContext, key: string, limit?: number): Promise<boolean> {
    if (limit === undefined) {
      await this.next(tenant, key);
      return true;
    }
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const doc = await this.model
          .findOneAndUpdate(
            this.scoped(tenant, { key, seq: { $lt: limit } }) as never,
            { $inc: { seq: 1 } } as never,
            { upsert: true, returnDocument: 'after' },
          )
          .exec();
        if (doc) return true;
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
        // Counter chha: limit pugyo ki (false), ki dui jana ek sath banaudai thiye (feri try)?
        const existing = await this.model.findOne(this.scoped(tenant, { key }) as never).exec();
        if (existing && existing.seq >= limit) return false;
      }
    }
    throw new Error('Could not claim a seat');
  }

  async release(tenant: TenantContext, key: string): Promise<void> {
    await this.model
      .updateOne(this.scoped(tenant, { key, seq: { $gt: 0 } }) as never, { $inc: { seq: -1 } } as never)
      .exec();
  }
}