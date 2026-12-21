import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { TenantRepository } from '../common/tenancy/tenant.repository';
import { AcademicSession } from './schemas/academic-session.schema';
import { Program } from './schemas/program.schema';
import { Term } from './schemas/term.schema';

@Injectable()
export class ProgramsRepository extends TenantRepository<Program> {
  constructor(@InjectModel(Program.name) model: Model<Program>) {
    super(model);
  }
}

@Injectable()
export class TermsRepository extends TenantRepository<Term> {
  constructor(@InjectModel(Term.name) model: Model<Term>) {
    super(model);
  }
}

@Injectable()
export class SessionsRepository extends TenantRepository<AcademicSession> {
  constructor(@InjectModel(AcademicSession.name) model: Model<AcademicSession>) {
    super(model);
  }
}