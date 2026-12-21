import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@collegeos/permissions';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import { CreateSessionDto, ListSessionsDto, UpdateSessionDto } from './dto/session.dto';
import { SessionsService } from './sessions.service';

@ApiTags('academic-sessions')
@Controller('academic-sessions')
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @RequirePermissions(PERMISSIONS.ACADEMICS_VIEW)
  @Get()
  async list(@Req() req: AuthedRequest, @Query() query: ListSessionsDto) {
    const { items, meta } = await this.sessions.list(req.tenant!, query);
    return { message: 'OK', data: items, meta };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_VIEW)
  @Get(':id')
  async findOne(@Req() req: AuthedRequest, @Param('id') id: string) {
    return { message: 'OK', data: await this.sessions.findOne(req.tenant!, id) };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Post()
  async create(@Req() req: AuthedRequest, @Body() dto: CreateSessionDto) {
    const data = await this.sessions.create(req.tenant!, req.auth!.actorId, dto, metaOf(req));
    return { message: 'Session created', data };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Post(':id/set-current')
  @HttpCode(200)
  async setCurrent(@Req() req: AuthedRequest, @Param('id') id: string) {
    const data = await this.sessions.setCurrent(req.tenant!, req.auth!.actorId, id, metaOf(req));
    return { message: 'Current session updated', data };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Patch(':id')
  @HttpCode(200)
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: UpdateSessionDto) {
    const data = await this.sessions.update(req.tenant!, req.auth!.actorId, id, dto, metaOf(req));
    return { message: 'Session updated', data };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Delete(':id')
  @HttpCode(200)
  async archive(@Req() req: AuthedRequest, @Param('id') id: string) {
    const data = await this.sessions.archive(req.tenant!, req.auth!.actorId, id, metaOf(req));
    return { message: 'Session archived', data };
  }
}