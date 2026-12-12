import { describe, expect, it, vi } from 'vitest';
import { DynamodbClientLifecycle } from './dynamodb-client-lifecycle.provider.js';
import type { DynamoDBClient } from '@aws-sdk/client-dynamodb';

describe('DynamodbClientLifecycle', () => {
  it('should destroy the DynamoDB client when the module is destroyed', () => {
    const destroy = vi.fn();

    const client = {
      destroy,
    } as unknown as DynamoDBClient;

    const lifecycle = new DynamodbClientLifecycle(client);

    lifecycle.onModuleDestroy();

    expect(destroy).toHaveBeenCalledOnce();
  });
});
