import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../common/decorators/public.decorator';
import { RateLimit } from '../common/guards/rate-limit';
import { TenantsService } from './tenants.service';

@ApiTags('tenants')
@Controller('tenants')
export class TenantsController {
  constructor(private readonly tenants: TenantsService) {}

  @Public()
  @RateLimit(60, 60)
  @Get('resolve')
  async resolve(@Query('slug') slug?: string) {
    return { message: 'OK', data: await this.tenants.resolvePublic(slug) };
  }
}