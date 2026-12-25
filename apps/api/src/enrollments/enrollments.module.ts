import { Module } from '@nestjs/common';
import { AcademicsModule } from '../academics/academics.module';
import { CollegeProfileModule } from '../college/college-profile.module';
import { CountersModule } from '../counters/counters.module';
import { StudentsModule } from '../students/students.module';
import { EnrollmentsDataModule } from './enrollments-data.module';
import { EnrollmentsController } from './enrollments.controller';
import { EnrollmentsService } from './enrollments.service';

@Module({
  imports: [EnrollmentsDataModule, StudentsModule, AcademicsModule, CountersModule, CollegeProfileModule],
  controllers: [EnrollmentsController],
  providers: [EnrollmentsService],
})
export class EnrollmentsModule {}