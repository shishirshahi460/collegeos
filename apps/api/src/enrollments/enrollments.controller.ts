import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@collegeos/permissions';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import {
  CreateEnrollmentDto,
  EndEnrollmentDto,
  ListEnrollmentsDto,
  PromoteEnrollmentDto,
  TransferEnrollmentDto,
  UpdateEnrollmentDto,
} from './dto/enrollment.dto';
import { EnrollmentsService } from './enrollments.service';

@ApiTags('enrollments')
@Controller('enrollments')
export class EnrollmentsController {
  constructor(private readonly enrollments: EnrollmentsService) {}

  @RequirePermissions(PERMISSIONS.ENROLLMENTS_VIEW)
  @Get()
  async list(@Req() req: AuthedRequest, @Query() query: ListEnrollmentsDto) {
    const { items, meta } = await this.enrollments.list(req.tenant!, query);
    return { message: 'OK', data: items, meta };
  }

  @RequirePermissions(PERMISSIONS.ENROLLMENTS_VIEW)
  @Get(':id')
  async findOne(@Req() req: AuthedRequest, @Param('id') id: string) {
    return { message: 'OK', data: await this.enrollments.findOne(req.tenant!, id) };
  }

  @RequirePermissions(PERMISSIONS.ENROLLMENTS_MANAGE)
  @Post()
  async create(@Req() req: AuthedRequest, @Body() dto: CreateEnrollmentDto) {
    const data = await this.enrollments.enroll(req.tenant!, req.auth!.actorId, dto, metaOf(req));
    return { message: 'Student enrolled', data };
  }

  @RequirePermissions(PERMISSIONS.ENROLLMENTS_MANAGE)
  @Patch(':id')
  @HttpCode(200)
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: UpdateEnrollmentDto) {
    const data = await this.enrollments.update(req.tenant!, req.auth!.actorId, id, dto, metaOf(req));
    return { message: 'Enrollment updated', data };
  }

  @RequirePermissions(PERMISSIONS.ENROLLMENTS_MANAGE)
  @Post(':id/promote')
  async promote(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: PromoteEnrollmentDto) {
    const data = await this.enrollments.promote(req.tenant!, req.auth!.actorId, id, dto, metaOf(req));
    return { message: 'Student promoted', data };
  }

  @RequirePermissions(PERMISSIONS.ENROLLMENTS_MANAGE)
  @Post(':id/transfer')
  async transfer(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: TransferEnrollmentDto) {
    const data = await this.enrollments.transfer(req.tenant!, req.auth!.actorId, id, dto, metaOf(req));
    return { message: 'Student transferred', data };
  }

  @RequirePermissions(PERMISSIONS.ENROLLMENTS_MANAGE)
  @Post(':id/end')
  @HttpCode(200)
  async end(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: EndEnrollmentDto) {
    const data = await this.enrollments.end(req.tenant!, req.auth!.actorId, id, dto, metaOf(req));
    return { message: 'Enrollment ended', data };
  }
}