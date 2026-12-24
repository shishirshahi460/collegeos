import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CountersRepository } from './counters.repository';
import { Counter, CounterSchema } from './schemas/counter.schema';

@Module({
  imports: [MongooseModule.forFeature([{ name: Counter.name, schema: CounterSchema }])],
  providers: [CountersRepository],
  exports: [CountersRepository],
})
export class CountersModule {}