import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@collegeos/permissions';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import { CreateTermDto, ListTermsDto, UpdateTermDto } from './dto/term.dto';
import { TermsService } from './terms.service';

@ApiTags('terms')
@Controller('terms')
export class TermsController {
  constructor(private readonly terms: TermsService) {}

  @RequirePermissions(PERMISSIONS.ACADEMICS_VIEW)
  @Get()
  async list(@Req() req: AuthedRequest, @Query() query: ListTermsDto) {
    const { items, meta } = await this.terms.list(req.tenant!, query);
    return { message: 'OK', data: items, meta };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_VIEW)
  @Get(':id')
  async findOne(@Req() req: AuthedRequest, @Param('id') id: string) {
    return { message: 'OK', data: await this.terms.findOne(req.tenant!, id) };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Post()
  async create(@Req() req: AuthedRequest, @Body() dto: CreateTermDto) {
    const data = await this.terms.create(req.tenant!, req.auth!.actorId, dto, metaOf(req));
    return { message: 'Term created', data };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Patch(':id')
  @HttpCode(200)
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: UpdateTermDto) {
    const data = await this.terms.update(req.tenant!, id, dto, req.auth!.actorId, metaOf(req));
    return { message: 'Term updated', data };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Delete(':id')
  @HttpCode(200)
  async archive(@Req() req: AuthedRequest, @Param('id') id: string) {
    const data = await this.terms.archive(req.tenant!, id, req.auth!.actorId, metaOf(req));
    return { message: 'Term archived', data };
  }
}