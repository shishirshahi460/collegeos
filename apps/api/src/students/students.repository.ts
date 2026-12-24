import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TenantRepository } from '../common/tenancy/tenant.repository';
import { Student } from './schemas/student.schema';

@Injectable()
export class StudentsRepository extends TenantRepository<Student> {
  constructor(@InjectModel(Student.name) model: Model<Student>) {
    super(model);
  }
}