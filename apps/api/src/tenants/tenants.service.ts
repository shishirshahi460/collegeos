import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { College } from '../colleges/schemas/college.schema';

const SLUG = /^[a-z0-9][a-z0-9-]{1,28}[a-z0-9]$/;

@Injectable()
export class TenantsService {
  constructor(@InjectModel(College.name) private readonly colleges: Model<College>) {}

  /**
   * Public resolve: active college matra. Missing, suspended, inactive, pending sabai
   * same 404 dinchha, taki kun subdomain chha bhanera bahira bata thaha nahos.
   */
  async resolvePublic(slug: string | undefined) {
    const normalized = (slug ?? '').trim().toLowerCase();
    if (!SLUG.test(normalized)) throw new NotFoundException('College not found');

    const college = await this.colleges
      .findOne({ subdomain: normalized, status: 'active' })
      .select('name subdomain')
      .exec();
    if (!college) throw new NotFoundException('College not found');

    return { name: college.name, subdomain: college.subdomain };
  }
}