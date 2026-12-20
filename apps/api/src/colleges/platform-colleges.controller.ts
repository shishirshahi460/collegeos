import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PlatformOnly } from '../common/decorators/platform-only.decorator';
import type { AuthedRequest } from '../common/types/authed-request';
import { metaOf } from '../common/types/request-meta';
import { CollegesService } from './colleges.service';
import { CreateCollegeDto } from './dto/create-college.dto';
import { ListCollegesDto } from './dto/list-colleges.dto';
import { UpdateCollegeDto } from './dto/update-college.dto';
import { UpdateStatusDto } from './dto/update-status.dto';

@ApiTags('platform-colleges')
@PlatformOnly()
@Controller('platform/colleges')
export class PlatformCollegesController {
  constructor(private readonly colleges: CollegesService) {}

  @Post()
  async create(@Body() dto: CreateCollegeDto, @Req() req: AuthedRequest) {
    const data = await this.colleges.create(dto, req.auth!, metaOf(req));
    return { message: 'College created', data };
  }

  @Get()
  async list(@Query() query: ListCollegesDto) {
    const { items, meta } = await this.colleges.list(query);
    return { message: 'OK', data: items, meta };
  }

  @Get(':id')
  async findOne(@Param('id') id: string) {
    return { message: 'OK', data: await this.colleges.findOne(id) };
  }

  @Patch(':id')
  @HttpCode(200)
  async update(@Param('id') id: string, @Body() dto: UpdateCollegeDto, @Req() req: AuthedRequest) {
    const data = await this.colleges.update(id, dto, req.auth!, metaOf(req));
    return { message: 'College updated', data };
  }

  @Patch(':id/status')
  @HttpCode(200)
  async updateStatus(@Param('id') id: string, @Body() dto: UpdateStatusDto, @Req() req: AuthedRequest) {
    const data = await this.colleges.updateStatus(id, dto, req.auth!, metaOf(req));
    return { message: 'College status updated', data };
  }
}