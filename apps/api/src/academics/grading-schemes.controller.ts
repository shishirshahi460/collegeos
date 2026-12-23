import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@collegeos/permissions';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import {
  AssignGradingSchemeDto,
  CreateGradingSchemeDto,
  ListGradingSchemesDto,
  UpdateGradingSchemeDto,
} from './dto/grading-scheme.dto';
import { GradingSchemesService } from './grading-schemes.service';

@ApiTags('grading-schemes')
@Controller('grading-schemes')
export class GradingSchemesController {
  constructor(private readonly schemes: GradingSchemesService) {}

  @RequirePermissions(PERMISSIONS.ACADEMICS_VIEW)
  @Get()
  async list(@Req() req: AuthedRequest, @Query() query: ListGradingSchemesDto) {
    const { items, meta } = await this.schemes.list(req.tenant!, query);
    return { message: 'OK', data: items, meta };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_VIEW)
  @Get(':id')
  async findOne(@Req() req: AuthedRequest, @Param('id') id: string) {
    return { message: 'OK', data: await this.schemes.findOne(req.tenant!, id) };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Post()
  async create(@Req() req: AuthedRequest, @Body() dto: CreateGradingSchemeDto) {
    const data = await this.schemes.create(req.tenant!, req.auth!.actorId, dto, metaOf(req));
    return { message: 'Grading scheme created', data };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Patch(':id')
  @HttpCode(200)
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: UpdateGradingSchemeDto) {
    const data = await this.schemes.update(req.tenant!, req.auth!.actorId, id, dto, metaOf(req));
    return { message: 'Grading scheme updated', data };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Delete(':id')
  @HttpCode(200)
  async archive(@Req() req: AuthedRequest, @Param('id') id: string) {
    const data = await this.schemes.archive(req.tenant!, req.auth!.actorId, id, metaOf(req));
    return { message: 'Grading scheme archived', data };
  }
}

@ApiTags('programs')
@Controller('programs')
export class ProgramGradingController {
  constructor(private readonly schemes: GradingSchemesService) {}

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Put(':id/grading-scheme')
  @HttpCode(200)
  async assign(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: AssignGradingSchemeDto) {
    const data = await this.schemes.assignToProgram(
      req.tenant!,
      req.auth!.actorId,
      id,
      dto.gradingSchemeId,
      metaOf(req),
    );
    return { message: 'Grading scheme updated for program', data };
  }
}