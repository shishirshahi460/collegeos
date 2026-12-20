import { Body, Controller, Get, HttpCode, Post, Req, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { PlatformOnly } from '../../common/decorators/platform-only.decorator';
import { RateLimit } from '../../common/guards/rate-limit';
import type { AuthedRequest } from '../../common/types/authed-request';
import { metaOf } from '../../common/types/request-meta';
import type { Env } from '../../config/env';
import { PLATFORM_SESSION_COOKIE } from '../auth.constants';
import { LoginDto } from '../dto/login.dto';
import { MfaCodeDto, MfaTokenDto } from '../dto/mfa.dto';
import { PlatformAuthService } from './platform-auth.service';

@ApiTags('platform-auth')
@Controller('platform/auth')
export class PlatformAuthController {
  constructor(
    private readonly auth: PlatformAuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private setCookie(res: Response, token: string, expires: Date) {
    res.cookie(PLATFORM_SESSION_COOKIE, token, {
      httpOnly: true,
      secure: this.config.get('NODE_ENV', { infer: true }) === 'production',
      sameSite: 'strict',
      path: '/',
      expires,
    });
  }

  @Public()
  @RateLimit(10, 60)
  @Post('login')
  @HttpCode(200)
  async login(@Body() dto: LoginDto, @Req() req: AuthedRequest) {
    const result = await this.auth.login(dto.email, dto.password, metaOf(req));
    return { message: 'Password accepted. MFA required.', data: result };
  }

  @Public()
  @RateLimit(10, 60)
  @Post('mfa/setup')
  @HttpCode(200)
  async mfaSetup(@Body() dto: MfaTokenDto, @Req() req: AuthedRequest) {
    return { message: 'Add this key to your authenticator app', data: await this.auth.mfaSetup(dto.mfaToken, metaOf(req)) };
  }

  @Public()
  @RateLimit(10, 60)
  @Post('mfa/enable')
  @HttpCode(200)
  async mfaEnable(
    @Body() dto: MfaCodeDto,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.auth.mfaEnable(dto.mfaToken, dto.code, metaOf(req));
    this.setCookie(res, r.token, r.expiresAt);
    return { message: 'MFA enabled', data: { user: r.user } };
  }

  @Public()
  @RateLimit(10, 60)
  @Post('mfa/verify')
  @HttpCode(200)
  async mfaVerify(
    @Body() dto: MfaCodeDto,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const r = await this.auth.mfaVerify(dto.mfaToken, dto.code, metaOf(req));
    this.setCookie(res, r.token, r.expiresAt);
    return { message: 'Logged in', data: { user: r.user } };
  }

  @PlatformOnly()
  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.auth!, metaOf(req));
    res.clearCookie(PLATFORM_SESSION_COOKIE, { path: '/' });
    return { message: 'Logged out', data: null };
  }

  @PlatformOnly()
  @Get('me')
  async me(@Req() req: AuthedRequest) {
    return { message: 'OK', data: await this.auth.me(req.auth!.actorId) };
  }
}