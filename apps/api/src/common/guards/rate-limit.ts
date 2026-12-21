import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  Module,
  SetMetadata,
} from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import type { Request } from 'express';

export const RATE_LIMIT_KEY = 'rateLimit';
export interface RateLimitOptions {
  limit: number;
  windowSec: number;
}
export const RateLimit = (limit: number, windowSec: number) =>
  SetMetadata(RATE_LIMIT_KEY, { limit, windowSec });

/** In-memory (1 server ko lagi). Redis aayepachhi shared store ma sarne. */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly hits = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly reflector: Reflector) {
    setInterval(() => this.sweep(), 60_000).unref();
  }

  canActivate(context: ExecutionContext): boolean {
    // Automated test ma ek nai IP bata dherai login huncha. NODE_ENV=test production ma kahile pani hudaina.
    if (process.env.NODE_ENV === 'test') return true;

    const opts = this.reflector.get<RateLimitOptions | undefined>(RATE_LIMIT_KEY, context.getHandler());
    if (!opts) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const key = `${req.ip ?? 'unknown'}|${req.method}|${req.route?.path ?? req.path}`;
    const now = Date.now();
    const entry = this.hits.get(key);

    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + opts.windowSec * 1000 });
      return true;
    }
    entry.count += 1;
    if (entry.count > opts.limit) {
      throw new HttpException('Too many requests. Please slow down.', HttpStatus.TOO_MANY_REQUESTS);
    }
    return true;
  }

  private sweep() {
    const now = Date.now();
    for (const [key, value] of this.hits) if (value.resetAt <= now) this.hits.delete(key);
  }
}

@Module({ providers: [{ provide: APP_GUARD, useClass: RateLimitGuard }] })
export class RateLimitModule {}