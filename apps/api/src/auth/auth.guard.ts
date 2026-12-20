import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PLATFORM_ONLY_KEY } from '../common/decorators/platform-only.decorator';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { REQUIRE_PERMISSIONS_KEY } from '../common/decorators/require-permissions.decorator';
import { TENANT_SCOPED_KEY } from '../common/decorators/tenant-scoped.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { TenancyService } from '../tenancy/tenancy.service';
import { PLATFORM_SESSION_COOKIE, SESSION_COOKIE } from './auth.constants';
import { AuthService } from './auth.service';
import { PlatformAuthService } from './platform/platform-auth.service';

/**
 * Ek thau ma: login -> (tenant) membership -> permission. Order sadhai yehi huncha.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    private readonly platformAuth: PlatformAuthService,
    private readonly tenancy: TenancyService,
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

    if (platformOnly) return true;

    const required =
      this.reflector.getAllAndOverride<string[] | undefined>(REQUIRE_PERMISSIONS_KEY, targets) ?? [];
    const tenantScoped =
      required.length > 0 ||
      !!this.reflector.getAllAndOverride<boolean>(TENANT_SCOPED_KEY, targets);
    if (!tenantScoped) return true;

    const raw = req.headers['x-tenant-slug'];
    req.tenant = await this.tenancy.resolve(Array.isArray(raw) ? raw[0] : raw, ctx.actorId);

    const granted = new Set(req.tenant.permissions);
    if (!required.every((p) => granted.has(p))) {
      throw new ForbiddenException('You do not have permission to do this');
    }
    return true;
  }
}