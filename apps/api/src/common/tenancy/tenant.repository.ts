import { BadRequestException } from '@nestjs/common';
import { Model, Types } from 'mongoose';
import type { TenantContext } from '../types/authed-request';

const OBJECT_ID = /^[a-f0-9]{24}$/i;

/** JavaScript chalaune operator: filter ma kahile pani dine hoina. */
const FORBIDDEN_FILTER_KEYS = new Set(['$where', '$function', '$accumulator']);

/** Arko collection ma pugne stage: tenant lai bypass garna sakchhan. */
const FORBIDDEN_STAGES = new Set([
  '$lookup',
  '$graphLookup',
  '$unionWith',
  '$merge',
  '$out',
  '$collStats',
  '$indexStats',
  '$currentOp',
  '$listSessions',
]);

function assertSafe(value: unknown, forbidden: Set<string>, depth = 0): void {
  if (depth > 12) throw new BadRequestException('Query is too deeply nested');
  if (Array.isArray(value)) {
    for (const item of value) assertSafe(item, forbidden, depth + 1);
    return;
  }
  if (value && typeof value === 'object') {
    for (const [key, inner] of Object.entries(value)) {
      if (forbidden.has(key)) throw new BadRequestException('Unsupported query operator');
      assertSafe(inner, forbidden, depth + 1);
    }
  }
}

export interface FindOptions {
  sort?: Record<string, 1 | -1>;
  skip?: number;
  limit?: number;
}

/**
 * College ko data haru ko sabai database access yehi bata jaanchha.
 * Pratyek query ma collegeId tenant context bata aafai thapinchha; caller le dieko
 * filter ma collegeId bhaye pani overwrite hunchha.
 *
 * `as never` ek thau ma matra: Mongoose ko filter type generic ma milaauna kathin chha,
 * tara filter hamile aafai banayeko (scoped) object ho.
 */
export abstract class TenantRepository<T extends { collegeId: Types.ObjectId }> {
  protected constructor(protected readonly model: Model<T>) {}

  private collegeObjectId(tenant: TenantContext): Types.ObjectId {
    if (!OBJECT_ID.test(tenant.collegeId)) throw new BadRequestException('Invalid tenant');
    return new Types.ObjectId(tenant.collegeId);
  }

  protected scoped(tenant: TenantContext, filter: Record<string, unknown> = {}): object {
    assertSafe(filter, FORBIDDEN_FILTER_KEYS);
    return { ...filter, collegeId: this.collegeObjectId(tenant) };
  }

  private cleanSet(set: Record<string, unknown>): Record<string, unknown> {
    const clean: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(set)) {
      if (key === '_id' || key === 'collegeId' || key.startsWith('$')) {
        throw new BadRequestException(`Field "${key}" cannot be updated`);
      }
      clean[key] = value;
    }
    return clean;
  }

  find(tenant: TenantContext, filter: Record<string, unknown> = {}, options: FindOptions = {}) {
    let query = this.model.find(this.scoped(tenant, filter) as never);
    if (options.sort) query = query.sort(options.sort);
    if (options.skip) query = query.skip(options.skip);
    if (options.limit) query = query.limit(options.limit);
    return query.exec();
  }

  count(tenant: TenantContext, filter: Record<string, unknown> = {}) {
    return this.model.countDocuments(this.scoped(tenant, filter) as never).exec();
  }

  findOne(tenant: TenantContext, filter: Record<string, unknown>) {
    return this.model.findOne(this.scoped(tenant, filter) as never).exec();
  }

  async findById(tenant: TenantContext, id: string) {
    if (!OBJECT_ID.test(id)) return null;
    return this.findOne(tenant, { _id: new Types.ObjectId(id) });
  }

  async create(tenant: TenantContext, data: Record<string, unknown>) {
    const payload: Record<string, unknown> = { ...data };
    delete payload._id;
    payload.collegeId = this.collegeObjectId(tenant);
    const doc = new this.model(payload as never);
    return doc.save();
  }

  async updateById(tenant: TenantContext, id: string, set: Record<string, unknown>) {
    if (!OBJECT_ID.test(id)) return null;
    const clean = this.cleanSet(set);
    return this.model
      .findOneAndUpdate(
        this.scoped(tenant, { _id: new Types.ObjectId(id) }) as never,
        { $set: clean } as never,
        { returnDocument: 'after', runValidators: true },
      )
      .exec();
  }

  /** Filter match garne sabai (aafnai college ko) record ma $set. Badlieko count return garchha. */
  async updateMany(
    tenant: TenantContext,
    filter: Record<string, unknown>,
    set: Record<string, unknown>,
  ): Promise<number> {
    const clean = this.cleanSet(set);
    const res = await this.model
      .updateMany(this.scoped(tenant, filter) as never, { $set: clean } as never)
      .exec();
    return res.modifiedCount;
  }

  /** Filter match garne ek record (aafnai college ko) ma $set / $unset; naya document return garchha (match nabhaye null). */
  async updateOne(
    tenant: TenantContext,
    filter: Record<string, unknown>,
    set: Record<string, unknown>,
    unset: string[] = [],
  ) {
    const clean = this.cleanSet(set);
    for (const key of unset) {
      if (key === '_id' || key === 'collegeId' || key.startsWith('$')) {
        throw new BadRequestException(`Field "${key}" cannot be changed`);
      }
    }
    const update = {
      $set: clean,
      ...(unset.length > 0 ? { $unset: Object.fromEntries(unset.map((key) => [key, 1])) } : {}),
    };
    return this.model
      .findOneAndUpdate(this.scoped(tenant, filter) as never, update as never, {
        returnDocument: 'after',
        runValidators: true,
      })
      .exec();
  }

  async deleteById(tenant: TenantContext, id: string): Promise<boolean> {
    if (!OBJECT_ID.test(id)) return false;
    const res = await this.model
      .deleteOne(this.scoped(tenant, { _id: new Types.ObjectId(id) }) as never)
      .exec();
    return res.deletedCount > 0;
  }

  /** Pahilo stage $match collegeId; baki pipeline ma cross-collection stage banda. */
  aggregate<R = unknown>(tenant: TenantContext, pipeline: Record<string, unknown>[]): Promise<R[]> {
    assertSafe(pipeline, new Set([...FORBIDDEN_STAGES, ...FORBIDDEN_FILTER_KEYS]));
    return this.model
      .aggregate<R>([{ $match: { collegeId: this.collegeObjectId(tenant) } }, ...pipeline] as never)
      .exec();
  }
}