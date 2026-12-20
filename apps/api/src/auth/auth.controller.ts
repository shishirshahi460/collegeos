import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { RateLimit } from '../common/guards/rate-limit';
import { Public } from '../common/decorators/public.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import type { Env } from '../config/env';
import { SESSION_COOKIE } from './auth.constants';
import { AuthService } from './auth.service';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';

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
    return { message: 'Account created', data: await this.auth.register(dto) };
  }

  @Public()
  @RateLimit(10, 60)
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
    return { message: 'OK', data: await this.auth.me(req.auth!.actorId) };
  }

  @Public()
  @RateLimit(5, 60)
  @Post('forgot-password')
  @HttpCode(200)
  async forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: AuthedRequest) {
    await this.auth.forgotPassword(dto.email, metaOf(req));
    return { message: 'If an account exists for this email, a reset link has been sent.', data: null };
  }

  @Public()
  @RateLimit(10, 60)
  @Post('reset-password')
  @HttpCode(200)
  async resetPassword(@Body() dto: ResetPasswordDto, @Req() req: AuthedRequest) {
    await this.auth.resetPassword(dto.token, dto.newPassword, metaOf(req));
    return { message: 'Password updated. Please log in again.', data: null };
  }

  @Get('sessions')
  async sessions(@Req() req: AuthedRequest) {
    return { message: 'OK', data: await this.auth.listSessions(req.auth!) };
  }

  @Post('sessions/revoke-others')
  @HttpCode(200)
  async revokeOthers(@Req() req: AuthedRequest) {
    const count = await this.auth.revokeOtherSessions(req.auth!, metaOf(req));
    return { message: 'Other sessions revoked', data: { count } };
  }

  @Delete('sessions/:id')
  @HttpCode(200)
  async revokeSession(@Param('id') id: string, @Req() req: AuthedRequest) {
    await this.auth.revokeSession(req.auth!, id, metaOf(req));
    return { message: 'Session revoked', data: null };
  }
}