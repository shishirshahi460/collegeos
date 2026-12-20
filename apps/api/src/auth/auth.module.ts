import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { MongooseModule } from '@nestjs/mongoose';
import { PlatformUsersModule } from '../platform-users/platform-users.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { PasswordService } from './password.service';
import { PlatformAuthController } from './platform/platform-auth.controller';
import { PlatformAuthService } from './platform/platform-auth.service';
import { PlatformBootstrapService } from './platform/platform-bootstrap.service';
import { PasswordResetToken, PasswordResetTokenSchema } from './schemas/password-reset-token.schema';
import { Session, SessionSchema } from './schemas/session.schema';
import { SessionsService } from './sessions.service';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Session.name, schema: SessionSchema },
      { name: PasswordResetToken.name, schema: PasswordResetTokenSchema },
    ]),
    UsersModule,
    PlatformUsersModule,
    TenancyModule,
  ],
  controllers: [AuthController, PlatformAuthController],
  providers: [
    AuthService,
    PlatformAuthService,
    PlatformBootstrapService,
    SessionsService,
    PasswordService,
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [AuthService, PlatformAuthService, SessionsService, PasswordService],
})
export class AuthModule {}