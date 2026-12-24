import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { College, CollegeSchema } from '../colleges/schemas/college.schema';
import { PlatformUsersModule } from '../platform-users/platform-users.module';
import { UsersModule } from '../users/users.module';
import { CustomRolesService } from './custom-roles.service';
import { MembersAdminService } from './members-admin.service';
import { MembershipsService } from './memberships.service';
import { PlatformMembershipsController } from './platform-memberships.controller';
import { PlatformMembershipsService } from './platform-memberships.service';
import { MembershipsRepository, RolesRepository } from './roles.repository';
import { RolesService } from './roles.service';
import { RolesSyncService } from './roles-sync.service';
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
  providers: [
    TenancyService,
    RolesService,
    MembershipsService,
    PlatformMembershipsService,
    RolesRepository,
    MembershipsRepository,
    CustomRolesService,
    MembersAdminService,
    RolesSyncService,
  ],
  exports: [TenancyService, RolesService, MembershipsService, RolesRepository, MembershipsRepository],
})
export class TenancyModule {}