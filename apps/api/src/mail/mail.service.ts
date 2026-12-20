import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Env } from '../config/env';

/** Dev ma email log ma dekhaucha. Real provider (Phase 10) ma replace hunchha. */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly config: ConfigService<Env, true>) {}

  async send(to: string, subject: string, text: string): Promise<void> {
    if (this.config.get('NODE_ENV', { infer: true }) === 'production') {
      this.logger.error(`Mail provider not configured; "${subject}" to ${to} was not sent`);
      return;
    }
    this.logger.warn(`[DEV MAIL] to=${to} | ${subject}\n${text}`);
  }
}