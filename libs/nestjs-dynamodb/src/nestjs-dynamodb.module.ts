import { Module } from '@nestjs/common';
import { NestjsDynamodbService } from './nestjs-dynamodb.service.js';

@Module({
  providers: [NestjsDynamodbService],
  exports: [NestjsDynamodbService],
})
export class NestjsDynamodbModule {}
