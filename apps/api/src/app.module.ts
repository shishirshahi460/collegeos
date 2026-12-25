import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AcademicsModule } from './academics/academics.module';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CollegeProfileModule } from './college/college-profile.module';
import { CollegesModule } from './colleges/colleges.module';
import { RateLimitModule } from './common/guards/rate-limit';
import { validateEnv, type Env } from './config/env';
import { CountersModule } from './counters/counters.module';
import { DepartmentsModule } from './departments/departments.module';
import { EnrollmentsModule } from './enrollments/enrollments.module';
import { HealthModule } from './health/health.module';
import { InvitationsModule } from './invitations/invitations.module';
import { MailModule } from './mail/mail.module';
import { PlatformUsersModule } from './platform-users/platform-users.module';
import { StudentsModule } from './students/students.module';
import { TenancyModule } from './tenancy/tenancy.module';
import { TenantsModule } from './tenants/tenants.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnv }),
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        uri: config.get('MONGODB_URI', { infer: true }),
      }),
    }),
    AuditModule,
    MailModule,
    RateLimitModule,
    UsersModule,
    PlatformUsersModule,
    AuthModule,
    CollegesModule,
    TenantsModule,
    TenancyModule,
    CollegeProfileModule,
    CountersModule,
    DepartmentsModule,
    AcademicsModule,
    StudentsModule,
    EnrollmentsModule,
    InvitationsModule,
    HealthModule,
  ],
})
export class AppModule {}