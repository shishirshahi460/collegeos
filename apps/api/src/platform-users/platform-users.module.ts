import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PlatformUsersService } from './platform-users.service';
import { PlatformUser, PlatformUserSchema } from './schemas/platform-user.schema';

@Module({
  imports: [MongooseModule.forFeature([{ name: PlatformUser.name, schema: PlatformUserSchema }])],
  providers: [PlatformUsersService],
  exports: [PlatformUsersService],
})
export class PlatformUsersModule {}