import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { College, CollegeSchema } from '../colleges/schemas/college.schema';
import { CollegeProfileController } from './college-profile.controller';
import { CollegeProfileService } from './college-profile.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: College.name, schema: CollegeSchema }])],
  controllers: [CollegeProfileController],
  providers: [CollegeProfileService],
})
export class CollegeProfileModule {}