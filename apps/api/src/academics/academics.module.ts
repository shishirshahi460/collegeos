import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DepartmentsModule } from '../departments/departments.module';
import { ProgramsRepository, SessionsRepository, TermsRepository } from './academics.repositories';
import { ProgramsController } from './programs.controller';
import { ProgramsService } from './programs.service';
import { AcademicSession, AcademicSessionSchema } from './schemas/academic-session.schema';
import { Program, ProgramSchema } from './schemas/program.schema';
import { Term, TermSchema } from './schemas/term.schema';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';
import { TermsController } from './terms.controller';
import { TermsService } from './terms.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Program.name, schema: ProgramSchema },
      { name: Term.name, schema: TermSchema },
      { name: AcademicSession.name, schema: AcademicSessionSchema },
    ]),
    DepartmentsModule,
  ],
  controllers: [ProgramsController, TermsController, SessionsController],
  providers: [
    ProgramsRepository,
    TermsRepository,
    SessionsRepository,
    ProgramsService,
    TermsService,
    SessionsService,
  ],
  exports: [ProgramsService, TermsService, SessionsService],
})
export class AcademicsModule {}