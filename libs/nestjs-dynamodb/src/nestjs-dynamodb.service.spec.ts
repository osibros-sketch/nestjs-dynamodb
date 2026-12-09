import { Test, TestingModule } from '@nestjs/testing';
import { NestjsDynamodbService } from './nestjs-dynamodb.service.js';

describe('NestjsDynamodbService', () => {
  let service: NestjsDynamodbService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [NestjsDynamodbService],
    }).compile();

    service = module.get<NestjsDynamodbService>(NestjsDynamodbService);
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
