import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { College, CollegeSchema } from '../colleges/schemas/college.schema';
import { CollegeProfileController } from './college-profile.controller';
import { CollegeProfileService } from './college-profile.service';
import { CollegeSettingsService } from './college-settings.service';

@Module({
  imports: [MongooseModule.forFeature([{ name: College.name, schema: CollegeSchema }])],
  controllers: [CollegeProfileController],
  providers: [CollegeProfileService, CollegeSettingsService],
  exports: [CollegeSettingsService],
})
export class CollegeProfileModule {}