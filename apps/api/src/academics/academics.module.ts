import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { DepartmentsModule } from '../departments/departments.module';
import { ProgramsRepository, SessionsRepository, TermsRepository } from './academics.repositories';
import { GradingSchemesController, ProgramGradingController } from './grading-schemes.controller';
import { GradingSchemesService } from './grading-schemes.service';
import { ProgramsController } from './programs.controller';
import { ProgramsService } from './programs.service';
import { AcademicSession, AcademicSessionSchema } from './schemas/academic-session.schema';
import { GradingScheme, GradingSchemeSchema } from './schemas/grading-scheme.schema';
import { Program, ProgramSchema } from './schemas/program.schema';
import { Section, SectionSchema } from './schemas/section.schema';
import { Subject, SubjectSchema } from './schemas/subject.schema';
import { Term, TermSchema } from './schemas/term.schema';
import { SectionsController } from './sections.controller';
import { SectionsService } from './sections.service';
import { SessionsController } from './sessions.controller';
import { SessionsService } from './sessions.service';
import { GradingSchemesRepository, SectionsRepository, SubjectsRepository } from './structure.repositories';
import { SubjectsController } from './subjects.controller';
import { SubjectsService } from './subjects.service';
import { TermsController } from './terms.controller';
import { TermsService } from './terms.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Program.name, schema: ProgramSchema },
      { name: Term.name, schema: TermSchema },
      { name: AcademicSession.name, schema: AcademicSessionSchema },
      { name: GradingScheme.name, schema: GradingSchemeSchema },
      { name: Subject.name, schema: SubjectSchema },
      { name: Section.name, schema: SectionSchema },
    ]),
    DepartmentsModule,
  ],
  controllers: [
    ProgramsController,
    ProgramGradingController,
    TermsController,
    SessionsController,
    GradingSchemesController,
    SubjectsController,
    SectionsController,
  ],
  providers: [
    ProgramsRepository,
    TermsRepository,
    SessionsRepository,
    GradingSchemesRepository,
    SubjectsRepository,
    SectionsRepository,
    ProgramsService,
    TermsService,
    SessionsService,
    GradingSchemesService,
    SubjectsService,
    SectionsService,
  ],
  exports: [ProgramsService, TermsService, SessionsService, GradingSchemesService, SubjectsService, SectionsService, ProgramsRepository, TermsRepository, SessionsRepository, SectionsRepository],
})
export class AcademicsModule {}