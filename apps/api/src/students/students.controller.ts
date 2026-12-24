import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@collegeos/permissions';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import {
  CreateGuardianDto,
  CreateStudentDto,
  ListStudentsDto,
  UpdateGuardianDto,
  UpdateStudentDto,
  UpdateStudentStatusDto,
} from './dto/student.dto';
import { StudentsService, type Viewer } from './students.service';

const viewerOf = (req: AuthedRequest): Viewer => ({
  personal: req.tenant!.permissions.includes(PERMISSIONS.STUDENTS_PERSONAL_VIEW),
});

@ApiTags('students')
@Controller('students')
export class StudentsController {
  constructor(private readonly students: StudentsService) {}

  @RequirePermissions(PERMISSIONS.STUDENTS_VIEW)
  @Get()
  async list(@Req() req: AuthedRequest, @Query() query: ListStudentsDto) {
    const { items, meta } = await this.students.list(req.tenant!, query, viewerOf(req));
    return { message: 'OK', data: items, meta };
  }

  @RequirePermissions(PERMISSIONS.STUDENTS_VIEW)
  @Get(':id')
  async findOne(@Req() req: AuthedRequest, @Param('id') id: string) {
    return { message: 'OK', data: await this.students.findOne(req.tenant!, id, viewerOf(req)) };
  }

  @RequirePermissions(PERMISSIONS.STUDENTS_CREATE)
  @Post()
  async create(@Req() req: AuthedRequest, @Body() dto: CreateStudentDto) {
    const data = await this.students.create(req.tenant!, req.auth!.actorId, dto, viewerOf(req), metaOf(req));
    return { message: 'Student created', data };
  }

  @RequirePermissions(PERMISSIONS.STUDENTS_UPDATE)
  @Patch(':id')
  @HttpCode(200)
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: UpdateStudentDto) {
    const data = await this.students.update(req.tenant!, req.auth!.actorId, id, dto, viewerOf(req), metaOf(req));
    return { message: 'Student updated', data };
  }

  @RequirePermissions(PERMISSIONS.STUDENTS_UPDATE)
  @Patch(':id/status')
  @HttpCode(200)
  async setStatus(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: UpdateStudentStatusDto) {
    const data = await this.students.setStatus(req.tenant!, req.auth!.actorId, id, dto.status, viewerOf(req), metaOf(req));
    return { message: 'Student status updated', data };
  }

  @RequirePermissions(PERMISSIONS.STUDENTS_ARCHIVE)
  @Delete(':id')
  @HttpCode(200)
  async archive(@Req() req: AuthedRequest, @Param('id') id: string) {
    const data = await this.students.archive(req.tenant!, req.auth!.actorId, id, viewerOf(req), metaOf(req));
    return { message: 'Student archived', data };
  }

  // Guardian ko data personal ho: students.update ra students.personal.view duitai chahincha.
  @RequirePermissions(PERMISSIONS.STUDENTS_UPDATE, PERMISSIONS.STUDENTS_PERSONAL_VIEW)
  @Post(':id/guardians')
  async addGuardian(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: CreateGuardianDto) {
    const data = await this.students.addGuardian(req.tenant!, req.auth!.actorId, id, dto, metaOf(req));
    return { message: 'Guardian added', data };
  }

  @RequirePermissions(PERMISSIONS.STUDENTS_UPDATE, PERMISSIONS.STUDENTS_PERSONAL_VIEW)
  @Patch(':id/guardians/:guardianId')
  @HttpCode(200)
  async updateGuardian(
    @Req() req: AuthedRequest,
    @Param('id') id: string,
    @Param('guardianId') guardianId: string,
    @Body() dto: UpdateGuardianDto,
  ) {
    const data = await this.students.updateGuardian(req.tenant!, req.auth!.actorId, id, guardianId, dto, metaOf(req));
    return { message: 'Guardian updated', data };
  }

  @RequirePermissions(PERMISSIONS.STUDENTS_UPDATE, PERMISSIONS.STUDENTS_PERSONAL_VIEW)
  @Delete(':id/guardians/:guardianId')
  @HttpCode(200)
  async removeGuardian(@Req() req: AuthedRequest, @Param('id') id: string, @Param('guardianId') guardianId: string) {
    const data = await this.students.removeGuardian(req.tenant!, req.auth!.actorId, id, guardianId, metaOf(req));
    return { message: 'Guardian removed', data };
  }
}