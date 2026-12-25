import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { EnrollmentsRepository } from './enrollments.repository';
import { Enrollment, EnrollmentSchema } from './schemas/enrollment.schema';

/** Kunai module sanga nabhaeko: StudentsModule ra EnrollmentsModule le cycle nabanai dubai le use garna. */
@Module({
  imports: [MongooseModule.forFeature([{ name: Enrollment.name, schema: EnrollmentSchema }])],
  providers: [EnrollmentsRepository],
  exports: [EnrollmentsRepository],
})
export class EnrollmentsDataModule {}