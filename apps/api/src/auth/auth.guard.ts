import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { PLATFORM_ONLY_KEY } from '../common/decorators/platform-only.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { PLATFORM_SESSION_COOKIE, SESSION_COOKIE } from './auth.constants';
import { AuthService } from './auth.service';
import { PlatformAuthService } from './platform/platform-auth.service';

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly platformAuth: PlatformAuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) return true;

    const platformOnly = !!this.reflector.getAllAndOverride<boolean>(PLATFORM_ONLY_KEY, targets);
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const token = req.cookies?.[platformOnly ? PLATFORM_SESSION_COOKIE : SESSION_COOKIE] as
      | string
      | undefined;
    if (!token) throw new UnauthorizedException('Authentication required');

    const ctx = platformOnly
      ? await this.platformAuth.validateSession(token)
      : await this.auth.validateSession(token);
    if (!ctx) throw new UnauthorizedException('Authentication required');

    req.auth = ctx;
    return true;
  }
}