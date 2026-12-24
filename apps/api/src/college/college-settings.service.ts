import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { College } from '../colleges/schemas/college.schema';
import { DEFAULT_STUDENT_CODE_PATTERN } from '../common/utils/student-code';

export interface StudentSettings {
  prefix: string;
  pattern: string;
  timezone: string;
}

@Injectable()
export class CollegeSettingsService {
  constructor(@InjectModel(College.name) private readonly model: Model<College>) {}

  async forStudents(collegeId: string): Promise<StudentSettings> {
    const college = await this.model
      .findById(collegeId)
      .select('subdomain timezone studentCodePrefix studentCodePattern')
      .exec();
    if (!college) throw new NotFoundException('College not found');

    const fallbackPrefix = college.subdomain.toUpperCase().slice(0, 10).replace(/-+$/, '');
    return {
      prefix: college.studentCodePrefix || fallbackPrefix,
      pattern: college.studentCodePattern || DEFAULT_STUDENT_CODE_PATTERN,
      timezone: college.timezone || 'Asia/Kathmandu',
    };
  }
}