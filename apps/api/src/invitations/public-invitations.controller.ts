import { BadRequestException, Body, Controller, Get, HttpCode, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { RateLimit } from '../common/guards/rate-limit';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import { AcceptInvitationDto } from './dto/accept-invitation.dto';
import { InvitationsService } from './invitations.service';

@ApiTags('invitations')
@Controller('invitations')
export class PublicInvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Public()
  @RateLimit(30, 60)
  @Get('preview')
  async preview(@Query('token') token?: string) {
    if (!token || token.length < 20 || token.length > 200) {
      throw new BadRequestException('Invalid invitation link');
    }
    return { message: 'OK', data: await this.invitations.preview(token) };
  }

  @Public()
  @RateLimit(10, 60)
  @Post('accept')
  @HttpCode(200)
  async accept(@Body() dto: AcceptInvitationDto, @Req() req: AuthedRequest) {
    return { message: 'Invitation accepted', data: await this.invitations.accept(dto, metaOf(req)) };
  }
}