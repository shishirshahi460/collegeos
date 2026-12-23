import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TenantRepository } from '../common/tenancy/tenant.repository';
import { GradingScheme } from './schemas/grading-scheme.schema';
import { Section } from './schemas/section.schema';
import { Subject } from './schemas/subject.schema';

@Injectable()
export class GradingSchemesRepository extends TenantRepository<GradingScheme> {
  constructor(@InjectModel(GradingScheme.name) model: Model<GradingScheme>) {
    super(model);
  }
}

@Injectable()
export class SubjectsRepository extends TenantRepository<Subject> {
  constructor(@InjectModel(Subject.name) model: Model<Subject>) {
    super(model);
  }
}

@Injectable()
export class SectionsRepository extends TenantRepository<Section> {
  constructor(@InjectModel(Section.name) model: Model<Section>) {
    super(model);
  }
}