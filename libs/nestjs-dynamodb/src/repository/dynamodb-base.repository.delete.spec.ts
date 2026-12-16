import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DeleteCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';

import { DynamodbBaseRepository } from './dynamodb-base.repository.js';
import type { DynamodbEntity } from '../entity/dynamodb-entity.interface.js';
import type { ResolvedDynamodbConfig } from '../config/dynamodb-config.util.js';
import { NotFoundError } from '../errors/not-found.error.js';
import { DynamodbError } from '../errors/dynamodb.error.js';

interface TestEntity extends DynamodbEntity {
  name: string;
}

class TestRepository extends DynamodbBaseRepository<TestEntity> {
  protected readonly entityType = 'TEST';
}

describe('DynamodbBaseRepository - Delete', () => {
  let repository: TestRepository;
  let client: DynamoDBDocumentClient;
  let send: ReturnType<typeof vi.fn>;

  const config: ResolvedDynamodbConfig = {
    tableName: 'test-table',
    maxAttempts: 3,
    retryMode: 'standard',
  };

  const entity: TestEntity = {
    PK: 'USER#123',
    SK: 'PROFILE',
    entityType: 'TEST',
    name: 'Test User',
  };

  beforeEach(() => {
    send = vi.fn();

    client = {
      send,
    } as unknown as DynamoDBDocumentClient;

    repository = new TestRepository(client, config);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('hardDelete()', () => {
    it('should delete an existing entity and return its previous attributes', async () => {
      send.mockResolvedValue({
        Attributes: entity,
      });

      const result = await repository.hardDelete(entity.PK, entity.SK);

      expect(result).toEqual(entity);
      expect(send).toHaveBeenCalledOnce();

      const command = send.mock.calls[0][0];

      expect(command).toBeInstanceOf(DeleteCommand);
      expect(command.input).toEqual({
        TableName: 'test-table',
        Key: {
          PK: entity.PK,
          SK: entity.SK,
        },
        ConditionExpression: 'attribute_exists(PK) AND attribute_exists(SK)',
        ReturnValues: 'ALL_OLD',
      });
    });

    it('should throw NotFoundError when no attributes are returned', async () => {
      send.mockResolvedValue({});

      await expect(
        repository.hardDelete(entity.PK, entity.SK),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('should convert ConditionalCheckFailedException into NotFoundError', async () => {
      const error = Object.assign(new Error('Conditional check failed'), {
        name: 'ConditionalCheckFailedException',
      });

      send.mockRejectedValue(error);

      await expect(
        repository.hardDelete(entity.PK, entity.SK),
      ).rejects.toBeInstanceOf(NotFoundError);
    });

    it('should reject when the returned entityType is unexpected', async () => {
      send.mockResolvedValue({
        Attributes: {
          ...entity,
          entityType: 'UNEXPECTED',
        },
      });

      await expect(
        repository.hardDelete(entity.PK, entity.SK),
      ).rejects.toBeInstanceOf(DynamodbError);
    });

    it('should normalize unexpected DynamoDB errors', async () => {
      send.mockRejectedValue(new Error('Unexpected database failure'));

      await expect(
        repository.hardDelete(entity.PK, entity.SK),
      ).rejects.toBeInstanceOf(DynamodbError);
    });
  });

  describe('buildDelete()', () => {
    it('should build a transactional delete operation', () => {
      const operation = repository.buildDelete(entity.PK, entity.SK);

      expect(operation).toEqual({
        context: {
          entityType: 'TEST',
          pk: entity.PK,
          sk: entity.SK,
        },
        transactItem: {
          Delete: {
            TableName: 'test-table',
            Key: {
              PK: entity.PK,
              SK: entity.SK,
            },
            ConditionExpression:
              'attribute_exists(PK) AND attribute_exists(SK)',
          },
        },
      });
    });

    it('should not execute a DynamoDB command', () => {
      repository.buildDelete(entity.PK, entity.SK);

      expect(send).not.toHaveBeenCalled();
    });
  });
});
