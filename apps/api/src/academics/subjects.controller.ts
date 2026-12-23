import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@collegeos/permissions';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import { CreateSubjectDto, ListSubjectsDto, UpdateSubjectDto } from './dto/subject.dto';
import { SubjectsService } from './subjects.service';

@ApiTags('subjects')
@Controller('subjects')
export class SubjectsController {
  constructor(private readonly subjects: SubjectsService) {}

  @RequirePermissions(PERMISSIONS.ACADEMICS_VIEW)
  @Get()
  async list(@Req() req: AuthedRequest, @Query() query: ListSubjectsDto) {
    const { items, meta } = await this.subjects.list(req.tenant!, query);
    return { message: 'OK', data: items, meta };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_VIEW)
  @Get(':id')
  async findOne(@Req() req: AuthedRequest, @Param('id') id: string) {
    return { message: 'OK', data: await this.subjects.findOne(req.tenant!, id) };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Post()
  async create(@Req() req: AuthedRequest, @Body() dto: CreateSubjectDto) {
    const data = await this.subjects.create(req.tenant!, req.auth!.actorId, dto, metaOf(req));
    return { message: 'Subject created', data };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Patch(':id')
  @HttpCode(200)
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: UpdateSubjectDto) {
    const data = await this.subjects.update(req.tenant!, req.auth!.actorId, id, dto, metaOf(req));
    return { message: 'Subject updated', data };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Delete(':id')
  @HttpCode(200)
  async archive(@Req() req: AuthedRequest, @Param('id') id: string) {
    const data = await this.subjects.archive(req.tenant!, req.auth!.actorId, id, metaOf(req));
    return { message: 'Subject archived', data };
  }
}