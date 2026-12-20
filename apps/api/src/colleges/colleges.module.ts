import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PlatformUsersModule } from '../platform-users/platform-users.module';
import { CollegesService } from './colleges.service';
import { PlatformCollegesController } from './platform-colleges.controller';
import { College, CollegeSchema } from './schemas/college.schema';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: College.name, schema: CollegeSchema }]),
    PlatformUsersModule,
  ],
  controllers: [PlatformCollegesController],
  providers: [CollegesService],
  exports: [CollegesService],
})
export class CollegesModule {}