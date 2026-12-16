import {
  BatchGetCommand,
  DynamoDBDocumentClient,
  QueryCommand,
} from '@aws-sdk/lib-dynamodb';
import { DynamodbBaseRepository } from './dynamodb-base.repository.js';
import type { DynamodbEntity } from '../entity/dynamodb-entity.interface.js';

interface TestEntity extends DynamodbEntity {
  name: string;
  deletedAt?: number;
}

class TestRepository extends DynamodbBaseRepository<TestEntity> {
  protected readonly entityType = 'TEST';
}

describe('DynamodbBaseRepository - Read', () => {
  let repository: TestRepository;
  let client: DynamoDBDocumentClient;

  const config = {
    tableName: 'test-table',
    maxAttempts: 3,
    retryMode: 'standard' as const,
  };

  const entity: TestEntity = {
    PK: 'USER#123',
    SK: 'PROFILE',
    entityType: 'TEST',
    name: 'Test User',
  };

  const deletedEntity: TestEntity = {
    ...entity,
    deletedAt: 123456789,
  };

  function getQueryCommand(): QueryCommand {
    const command = vi.mocked(client.send).mock.calls[0]?.[0];

    expect(command).toBeInstanceOf(QueryCommand);

    if (!(command instanceof QueryCommand)) {
      throw new Error('Expected a QueryCommand');
    }

    return command;
  }

  beforeEach(() => {
    client = {
      send: vi.fn(),
    } as unknown as DynamoDBDocumentClient;

    repository = new TestRepository(client, config);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('findByPkAndSk', () => {
    it('should return the retrieved entity', async () => {
      vi.mocked(client.send).mockResolvedValue({
        Item: entity,
      } as never);

      const result = await repository.findByPkAndSk('USER#123', 'PROFILE');

      expect(result).toEqual(entity);
      expect(client.send).toHaveBeenCalledTimes(1);

      const command = vi.mocked(client.send).mock.calls[0][0];

      expect(command).toMatchObject({
        input: {
          TableName: 'test-table',
          Key: {
            PK: 'USER#123',
            SK: 'PROFILE',
          },
        },
      });
    });

    it('should return null when the entity does not exist', async () => {
      vi.mocked(client.send).mockResolvedValue({} as never);

      const result = await repository.findByPkAndSk('USER#123', 'PROFILE');

      expect(result).toBeNull();
    });

    it('should return null when the entityType does not match', async () => {
      vi.mocked(client.send).mockResolvedValue({
        Item: {
          ...entity,
          entityType: 'OTHER',
        },
      } as never);

      const result = await repository.findByPkAndSk('USER#123', 'PROFILE');

      expect(result).toBeNull();
    });

    it('should exclude soft-deleted entities by default', async () => {
      vi.mocked(client.send).mockResolvedValue({
        Item: deletedEntity,
      } as never);

      const result = await repository.findByPkAndSk('USER#123', 'PROFILE');

      expect(result).toBeNull();
    });

    it('should return soft-deleted entities when includeDeleted is true', async () => {
      vi.mocked(client.send).mockResolvedValue({
        Item: deletedEntity,
      } as never);

      const result = await repository.findByPkAndSk(
        'USER#123',
        'PROFILE',
        true,
      );

      expect(result).toEqual(deletedEntity);
    });

    it('should normalize DynamoDB errors', async () => {
      vi.mocked(client.send).mockRejectedValue({
        name: 'ProvisionedThroughputExceededException',
      });

      await expect(
        repository.findByPkAndSk('USER#123', 'PROFILE'),
      ).rejects.toMatchObject({
        code: 'DB_THROUGHPUT_EXCEEDED',
        status: 503,
      });
    });
  });

  describe('batchFindByPkAndSk', () => {
    it('should return an empty array without calling DynamoDB for empty input', async () => {
      const result = await repository.batchFindByPkAndSk([]);

      expect(result).toEqual([]);
      expect(client.send).not.toHaveBeenCalled();
    });

    it('should retrieve entities using BatchGetCommand', async () => {
      vi.mocked(client.send).mockResolvedValue({
        Responses: {
          'test-table': [entity],
        },
      } as never);

      const result = await repository.batchFindByPkAndSk([
        {
          pk: 'USER#123',
          sk: 'PROFILE',
        },
      ]);

      expect(result).toEqual([entity]);
      expect(client.send).toHaveBeenCalledTimes(1);

      const command = vi.mocked(client.send).mock.calls[0][0];

      expect(command).toMatchObject({
        input: {
          RequestItems: {
            'test-table': {
              Keys: [
                {
                  PK: 'USER#123',
                  SK: 'PROFILE',
                },
              ],
            },
          },
        },
      });
    });

    it('should deduplicate identical keys', async () => {
      vi.mocked(client.send).mockResolvedValue({
        Responses: {
          'test-table': [entity],
        },
      } as never);

      const result = await repository.batchFindByPkAndSk([
        { pk: 'USER#123', sk: 'PROFILE' },
        { pk: 'USER#123', sk: 'PROFILE' },
      ]);

      expect(result).toEqual([entity]);
      expect(client.send).toHaveBeenCalledTimes(1);

      const command = vi.mocked(client.send).mock.calls[0][0];

      expect(command).toMatchObject({
        input: {
          RequestItems: {
            'test-table': {
              Keys: [
                {
                  PK: 'USER#123',
                  SK: 'PROFILE',
                },
              ],
            },
          },
        },
      });
    });

    it('should split requests into chunks of at most 100 keys', async () => {
      vi.mocked(client.send).mockResolvedValue({
        Responses: {
          'test-table': [],
        },
      } as never);

      const keys = Array.from({ length: 101 }, (_, index) => ({
        pk: `USER#${index}`,
        sk: 'PROFILE',
      }));

      await repository.batchFindByPkAndSk(keys);

      expect(client.send).toHaveBeenCalledTimes(2);

      const calls = vi.mocked(client.send).mock.calls;

      expect(calls[0][0]).toMatchObject({
        input: {
          RequestItems: {
            'test-table': {
              Keys: expect.arrayContaining([{ PK: 'USER#0', SK: 'PROFILE' }]),
            },
          },
        },
      });

      const firstCommand = calls[0][0] as BatchGetCommand;
      const secondCommand = calls[1][0] as BatchGetCommand;

      expect(
        firstCommand.input.RequestItems?.['test-table']?.Keys,
      ).toHaveLength(100);

      expect(
        secondCommand.input.RequestItems?.['test-table']?.Keys,
      ).toHaveLength(1);
    });

    it('should filter entities belonging to another entityType', async () => {
      vi.mocked(client.send).mockResolvedValue({
        Responses: {
          'test-table': [
            entity,
            {
              ...entity,
              PK: 'OTHER#123',
              entityType: 'OTHER',
            },
          ],
        },
      } as never);

      const result = await repository.batchFindByPkAndSk([
        { pk: 'USER#123', sk: 'PROFILE' },
        { pk: 'OTHER#123', sk: 'PROFILE' },
      ]);

      expect(result).toEqual([entity]);
    });

    it('should exclude soft-deleted entities by default', async () => {
      vi.mocked(client.send).mockResolvedValue({
        Responses: {
          'test-table': [entity, deletedEntity],
        },
      } as never);

      const result = await repository.batchFindByPkAndSk([
        { pk: 'USER#123', sk: 'PROFILE' },
      ]);

      expect(result).toEqual([entity]);
    });

    it('should include soft-deleted entities when includeDeleted is true', async () => {
      vi.mocked(client.send).mockResolvedValue({
        Responses: {
          'test-table': [entity, deletedEntity],
        },
      } as never);

      const result = await repository.batchFindByPkAndSk(
        [{ pk: 'USER#123', sk: 'PROFILE' }],
        true,
      );

      expect(result).toEqual([entity, deletedEntity]);
    });

    it('should retry unprocessed keys', async () => {
      vi.useFakeTimers();

      const unprocessedKeys = [
        {
          PK: 'USER#123',
          SK: 'PROFILE',
        },
      ];

      vi.mocked(client.send)
        .mockResolvedValueOnce({
          Responses: {
            'test-table': [],
          },
          UnprocessedKeys: {
            'test-table': {
              Keys: unprocessedKeys,
            },
          },
        } as never)
        .mockResolvedValueOnce({
          Responses: {
            'test-table': [entity],
          },
        } as never);

      const promise = repository.batchFindByPkAndSk([
        { pk: 'USER#123', sk: 'PROFILE' },
      ]);

      await vi.advanceTimersByTimeAsync(50);

      const result = await promise;

      expect(result).toEqual([entity]);
      expect(client.send).toHaveBeenCalledTimes(2);

      const retryCommand = vi.mocked(client.send).mock.calls[1][0];

      expect(retryCommand).toMatchObject({
        input: {
          RequestItems: {
            'test-table': {
              Keys: unprocessedKeys,
            },
          },
        },
      });
    });

    it('should throw when unprocessed keys remain after all retries', async () => {
      vi.useFakeTimers();

      const unprocessedKeys = [
        {
          PK: 'USER#123',
          SK: 'PROFILE',
        },
      ];

      vi.mocked(client.send).mockResolvedValue({
        Responses: {
          'test-table': [],
        },
        UnprocessedKeys: {
          'test-table': {
            Keys: unprocessedKeys,
          },
        },
      } as never);

      const promise = repository.batchFindByPkAndSk([
        { pk: 'USER#123', sk: 'PROFILE' },
      ]);

      const assertion = expect(promise).rejects.toMatchObject({
        code: 'DB_THROUGHPUT_EXCEEDED',
        status: 503,
      });

      // Five retry delays: 50 + 100 + 200 + 400 + 800 ms.
      await vi.advanceTimersByTimeAsync(1550);

      await assertion;

      expect(client.send).toHaveBeenCalledTimes(6);
    });

    it('should normalize DynamoDB errors', async () => {
      vi.mocked(client.send).mockRejectedValue({
        name: 'ProvisionedThroughputExceededException',
      });

      await expect(
        repository.batchFindByPkAndSk([{ pk: 'USER#123', sk: 'PROFILE' }]),
      ).rejects.toMatchObject({
        code: 'DB_THROUGHPUT_EXCEEDED',
        status: 503,
      });
    });
  });

  describe('query', () => {
    it('should query entities using a partition key', async () => {
      vi.mocked(client.send).mockResolvedValueOnce({
        Items: [entity],
        Count: 1,
      } as never);

      const result = await repository.query({
        pk: 'USER#123',
      });

      expect(result).toEqual({
        items: [entity],
        lastEvaluatedKey: undefined,
        count: 1,
      });

      const command = getQueryCommand();

      expect(command.input).toMatchObject({
        TableName: 'test-table',
        KeyConditionExpression: '#n1 = :v1',
        ExpressionAttributeNames: {
          '#n1': 'PK',
        },
        ExpressionAttributeValues: {
          ':v1': 'USER#123',
        },
        ScanIndexForward: true,
      });
    });

    it('should support an exact sort-key condition', async () => {
      vi.mocked(client.send).mockResolvedValueOnce({
        Items: [entity],
        Count: 1,
      } as never);

      await repository.query({
        pk: 'USER#123',
        sk: 'PROFILE#123',
      });

      const command = getQueryCommand();

      expect(command.input.KeyConditionExpression).toBe(
        '#n1 = :v1 AND #n2 = :v2',
      );

      expect(command.input.ExpressionAttributeNames).toEqual({
        '#n1': 'PK',
        '#n2': 'SK',
      });

      expect(command.input.ExpressionAttributeValues).toEqual({
        ':v1': 'USER#123',
        ':v2': 'PROFILE#123',
      });
    });

    it('should support a sort-key begins_with condition', async () => {
      vi.mocked(client.send).mockResolvedValueOnce({
        Items: [entity],
        Count: 1,
      } as never);

      await repository.query({
        pk: 'USER#123',
        skBeginsWith: 'PROFILE#',
      });

      const command = getQueryCommand();

      expect(command.input.KeyConditionExpression).toBe(
        '#n1 = :v1 AND begins_with(#n2, :v2)',
      );

      expect(command.input.ExpressionAttributeValues).toEqual({
        ':v1': 'USER#123',
        ':v2': 'PROFILE#',
      });
    });

    it('should support custom partition and sort key names', async () => {
      vi.mocked(client.send).mockResolvedValueOnce({
        Items: [entity],
        Count: 1,
      } as never);

      await repository.query({
        pk: 'USER#123',
        pkName: 'GSI1PK',
        skBeginsWith: 'PROFILE#',
        skName: 'GSI1SK',
      });

      const command = getQueryCommand();

      expect(command.input.ExpressionAttributeNames).toEqual({
        '#n1': 'GSI1PK',
        '#n2': 'GSI1SK',
      });
    });

    it('should pass index, filter, projection, and limit parameters', async () => {
      vi.mocked(client.send).mockResolvedValueOnce({
        Items: [entity],
        Count: 1,
      } as never);

      await repository.query({
        pk: 'USER#123',
        indexName: 'GSI1',
        filterExpression: '#status = :status',
        expressionNames: {
          '#status': 'status',
        },
        expressionValues: {
          ':status': 'active',
        },
        projectionExpression: 'PK, SK, #status',
        limit: 20,
      });

      const command = getQueryCommand();

      expect(command.input).toMatchObject({
        IndexName: 'GSI1',
        FilterExpression: '#status = :status',
        ProjectionExpression: 'PK, SK, #status',
        Limit: 20,
        ExpressionAttributeNames: {
          '#status': 'status',
          '#n1': 'PK',
        },
        ExpressionAttributeValues: {
          ':status': 'active',
          ':v1': 'USER#123',
        },
      });
    });

    it('should support pagination', async () => {
      const lastEvaluatedKey = {
        PK: 'USER#123',
        SK: 'PROFILE#123',
      };

      vi.mocked(client.send).mockResolvedValueOnce({
        Items: [entity],
        LastEvaluatedKey: lastEvaluatedKey,
        Count: 1,
      } as never);

      const result = await repository.query({
        pk: 'USER#123',
        exclusiveStartKey: lastEvaluatedKey,
      });

      expect(result.lastEvaluatedKey).toEqual(lastEvaluatedKey);

      const command = getQueryCommand();

      expect(command.input.ExclusiveStartKey).toEqual(lastEvaluatedKey);
    });

    it('should reverse the query sort order when requested', async () => {
      vi.mocked(client.send).mockResolvedValueOnce({
        Items: [entity],
        Count: 1,
      } as never);

      await repository.query({
        pk: 'USER#123',
        reverse: true,
      });

      expect(getQueryCommand().input.ScanIndexForward).toBe(false);
    });

    it('should return an empty result when no entities are found', async () => {
      vi.mocked(client.send).mockResolvedValueOnce({
        Items: [],
        Count: 0,
      } as never);

      const result = await repository.query({
        pk: 'USER#123',
      });

      expect(result).toEqual({
        items: [],
        lastEvaluatedKey: undefined,
        count: 0,
      });
    });

    it('should exclude entities with a different entityType', async () => {
      const otherEntity = {
        ...entity,
        entityType: 'OTHER',
      };

      vi.mocked(client.send).mockResolvedValueOnce({
        Items: [entity, otherEntity],
        Count: 2,
      } as never);

      const result = await repository.query({
        pk: 'USER#123',
      });

      expect(result.items).toEqual([entity]);
      expect(result.count).toBe(1);
    });

    it('should exclude soft-deleted entities by default', async () => {
      vi.mocked(client.send).mockResolvedValueOnce({
        Items: [entity, deletedEntity],
        Count: 2,
      } as never);

      const result = await repository.query({
        pk: 'USER#123',
      });

      expect(result.items).toEqual([entity]);
      expect(result.count).toBe(1);
    });

    it('should include soft-deleted entities when requested', async () => {
      vi.mocked(client.send).mockResolvedValueOnce({
        Items: [entity, deletedEntity],
        Count: 2,
      } as never);

      const result = await repository.query(
        {
          pk: 'USER#123',
        },
        true,
      );

      expect(result.items).toEqual([entity, deletedEntity]);
      expect(result.count).toBe(2);
    });

    it('should normalize DynamoDB errors', async () => {
      vi.mocked(client.send).mockRejectedValueOnce(
        new Error('DynamoDB query failed'),
      );

      await expect(
        repository.query({
          pk: 'USER#123',
        }),
      ).rejects.toMatchObject({
        code: 'DB_UNKNOWN',
      });
    });
  });
});
