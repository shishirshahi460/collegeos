import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CollegeProfileModule } from '../college/college-profile.module';
import { CountersModule } from '../counters/counters.module';
import { EnrollmentsDataModule } from '../enrollments/enrollments-data.module';
import { Student, StudentSchema } from './schemas/student.schema';
import { StudentsController } from './students.controller';
import { StudentsRepository } from './students.repository';
import { StudentsService } from './students.service';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Student.name, schema: StudentSchema }]),
    CountersModule,
    CollegeProfileModule,
    EnrollmentsDataModule,
  ],
  controllers: [StudentsController],
  providers: [StudentsRepository, StudentsService],
  exports: [StudentsService, StudentsRepository],
})
export class StudentsModule {}