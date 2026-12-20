import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TenantRepository } from '../common/tenancy/tenant.repository';
import { Department } from './schemas/department.schema';

@Injectable()
export class DepartmentsRepository extends TenantRepository<Department> {
  constructor(@InjectModel(Department.name) model: Model<Department>) {
    super(model);
  }
}