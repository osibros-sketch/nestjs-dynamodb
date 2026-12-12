import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { DYNAMODB_CLIENT } from '../constants/dynamodb.tokens.js';
import type { DynamoDBClient } from '@aws-sdk/client-dynamodb';

/**
 * Manages the lifecycle of the underlying DynamoDB client.
 */
@Injectable()
export class DynamodbClientLifecycle implements OnModuleDestroy {
  constructor(
    @Inject(DYNAMODB_CLIENT)
    private readonly client: DynamoDBClient,
  ) {}

  onModuleDestroy(): void {
    this.client.destroy();
  }
}
