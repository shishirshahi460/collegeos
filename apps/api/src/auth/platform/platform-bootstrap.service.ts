import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../../config/env';
import { PlatformUsersService } from '../../platform-users/platform-users.service';
import { PasswordService } from '../password.service';

/** Platform user kunai chhaina ra .env ma PLATFORM_ADMIN_* chha bhane pahilo super admin banaucha. */
@Injectable()
export class PlatformBootstrapService implements OnApplicationBootstrap {
  private readonly logger = new Logger(PlatformBootstrapService.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly users: PlatformUsersService,
    private readonly passwords: PasswordService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    const email = this.config.get('PLATFORM_ADMIN_EMAIL', { infer: true });
    const password = this.config.get('PLATFORM_ADMIN_PASSWORD', { infer: true });
    if (!email || !password) return;
    if ((await this.users.count()) > 0) return;

    await this.users.create({
      fullName: this.config.get('PLATFORM_ADMIN_NAME', { infer: true }) ?? 'Platform Admin',
      email: email.trim().toLowerCase(),
      passwordHash: await this.passwords.hash(password),
      role: 'super_admin',
    });
    this.logger.warn('First platform admin created. Remove PLATFORM_ADMIN_PASSWORD from .env now.');
  }
}