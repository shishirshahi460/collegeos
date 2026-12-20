import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { College, CollegeSchema } from '../colleges/schemas/college.schema';
import { PlatformUsersModule } from '../platform-users/platform-users.module';
import { UsersModule } from '../users/users.module';
import { MembershipsService } from './memberships.service';
import { PlatformMembershipsController } from './platform-memberships.controller';
import { PlatformMembershipsService } from './platform-memberships.service';
import { RolesService } from './roles.service';
import { Membership, MembershipSchema } from './schemas/membership.schema';
import { Role, RoleSchema } from './schemas/role.schema';
import { TenancyService } from './tenancy.service';
import { TenantController } from './tenant.controller';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: College.name, schema: CollegeSchema },
      { name: Role.name, schema: RoleSchema },
      { name: Membership.name, schema: MembershipSchema },
    ]),
    UsersModule,
    PlatformUsersModule,
  ],
  controllers: [TenantController, PlatformMembershipsController],
  providers: [TenancyService, RolesService, MembershipsService, PlatformMembershipsService],
  exports: [TenancyService, RolesService, MembershipsService],
})
export class TenancyModule {}