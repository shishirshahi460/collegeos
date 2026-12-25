import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TenantRepository } from '../common/tenancy/tenant.repository';
import { Enrollment } from './schemas/enrollment.schema';

@Injectable()
export class EnrollmentsRepository extends TenantRepository<Enrollment> {
  constructor(@InjectModel(Enrollment.name) model: Model<Enrollment>) {
    super(model);
  }
}