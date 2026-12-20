import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PERMISSIONS } from '@collegeos/permissions';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import { DepartmentsService } from './departments.service';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { ListDepartmentsDto } from './dto/list-departments.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';

@ApiTags('departments')
@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departments: DepartmentsService) {}

  @RequirePermissions(PERMISSIONS.ACADEMICS_VIEW)
  @Get()
  async list(@Req() req: AuthedRequest, @Query() query: ListDepartmentsDto) {
    const { items, meta } = await this.departments.list(req.tenant!, query);
    return { message: 'OK', data: items, meta };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_VIEW)
  @Get(':id')
  async findOne(@Req() req: AuthedRequest, @Param('id') id: string) {
    return { message: 'OK', data: await this.departments.findOne(req.tenant!, id) };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Post()
  async create(@Req() req: AuthedRequest, @Body() dto: CreateDepartmentDto) {
    const data = await this.departments.create(req.tenant!, req.auth!.actorId, dto, metaOf(req));
    return { message: 'Department created', data };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Patch(':id')
  @HttpCode(200)
  async update(@Req() req: AuthedRequest, @Param('id') id: string, @Body() dto: UpdateDepartmentDto) {
    const data = await this.departments.update(req.tenant!, req.auth!.actorId, id, dto, metaOf(req));
    return { message: 'Department updated', data };
  }

  @RequirePermissions(PERMISSIONS.ACADEMICS_MANAGE)
  @Delete(':id')
  @HttpCode(200)
  async archive(@Req() req: AuthedRequest, @Param('id') id: string) {
    const data = await this.departments.archive(req.tenant!, req.auth!.actorId, id, metaOf(req));
    return { message: 'Department archived', data };
  }
}