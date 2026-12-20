import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Public } from '../common/decorators/public.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import type { Env } from '../config/env';
import { SESSION_COOKIE } from './auth.constants';
import { AuthService, RequestMeta } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';

const metaOf = (req: AuthedRequest): RequestMeta => ({
  ip: req.ip,
  userAgent: req.headers['user-agent'],
});

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private get isProd() {
    return this.config.get('NODE_ENV', { infer: true }) === 'production';
  }

  // DEV MATRA: Phase 3 ma invitation flow le replace garchha.
  @Public()
  @Post('register')
  async register(@Body() dto: RegisterDto) {
    if (this.isProd) throw new NotFoundException();
    const user = await this.auth.register(dto);
    return { message: 'Account created', data: user };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.auth.login(dto.email, dto.password, metaOf(req));
    res.cookie(SESSION_COOKIE, result.token, {
      httpOnly: true,
      secure: this.isProd,
      sameSite: 'lax',
      path: '/',
      expires: result.expiresAt,
    });
    return { message: 'Logged in', data: { user: result.user } };
  }

  @Post('logout')
  @HttpCode(200)
  async logout(@Req() req: AuthedRequest, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(req.auth!, metaOf(req));
    res.clearCookie(SESSION_COOKIE, { path: '/' });
    return { message: 'Logged out', data: null };
  }

  @Get('me')
  async me(@Req() req: AuthedRequest) {
    return { message: 'OK', data: await this.auth.me(req.auth!.userId) };
  }
}