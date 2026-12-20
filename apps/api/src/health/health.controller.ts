import { Controller, Get } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ApiTags } from '@nestjs/swagger';
import type { Connection } from 'mongoose';
import { Public } from '../common/decorators/public.decorator';

@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(@InjectConnection() private readonly db: Connection) {}

  @Public()
  @Get('live')
  live() {
    return { message: 'Alive', data: { status: 'ok' } };
  }

  @Public()
  @Get('ready')
  ready() {
    const connected = this.db.readyState === 1;
    return {
      message: connected ? 'Ready' : 'Not ready',
      data: { mongo: connected ? 'up' : 'down' },
    };
  }
}