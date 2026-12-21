import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { PasswordService } from '../auth/password.service';
import { College, CollegeSchema } from '../colleges/schemas/college.schema';
import { PlatformUsersModule } from '../platform-users/platform-users.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { UsersModule } from '../users/users.module';
import { InvitationsRepository } from './invitations.repository';
import { InvitationsService } from './invitations.service';
import { PlatformInvitationsController } from './platform-invitations.controller';
import { PublicInvitationsController } from './public-invitations.controller';
import { Invitation, InvitationSchema } from './schemas/invitation.schema';
import { TenantInvitationsController } from './tenant-invitations.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Invitation.name, schema: InvitationSchema },
      { name: College.name, schema: CollegeSchema },
    ]),
    UsersModule,
    TenancyModule,
    PlatformUsersModule,
  ],
  controllers: [PublicInvitationsController, TenantInvitationsController, PlatformInvitationsController],
  providers: [InvitationsRepository, InvitationsService, PasswordService],
})
export class InvitationsModule {}