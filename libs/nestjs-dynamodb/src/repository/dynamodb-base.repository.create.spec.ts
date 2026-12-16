import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { BadRequestError } from '../errors/bad-request.error.js';
import { DynamodbEntity } from '../entity/dynamodb-entity.interface.js';
import { DynamodbBaseRepository } from './dynamodb-base.repository.js';

interface TestEntity extends DynamodbEntity {
  name: string;
}

class TestRepository extends DynamodbBaseRepository<TestEntity> {
  protected readonly entityType = 'TEST';
}

describe('DynamodbBaseRepository - Create', () => {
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

  beforeEach(() => {
    client = {
      send: vi.fn(),
    } as unknown as DynamoDBDocumentClient;

    repository = new TestRepository(client, config);
  });

  describe('putIfNotExists', () => {
    it('should create an entity and return it', async () => {
      vi.mocked(client.send).mockResolvedValue({} as never);

      const result = await repository.putIfNotExists(entity);

      expect(result).toBe(entity);
      expect(client.send).toHaveBeenCalledTimes(1);

      const command = vi.mocked(client.send).mock.calls[0][0];

      expect(command).toMatchObject({
        input: {
          TableName: 'test-table',
          Item: entity,
          ConditionExpression:
            'attribute_not_exists(PK) AND attribute_not_exists(SK)',
        },
      });
    });

    it('should reject entities with an invalid entityType', async () => {
      const invalidEntity = {
        ...entity,
        entityType: 'OTHER',
      };

      await expect(repository.putIfNotExists(invalidEntity)).rejects.toThrow(
        BadRequestError,
      );

      expect(client.send).not.toHaveBeenCalled();
    });

    it('should throw ConflictError when the entity already exists', async () => {
      const originalError = {
        name: 'ConditionalCheckFailedException',
        message: 'The conditional request failed',
      };

      vi.mocked(client.send).mockRejectedValue(originalError);

      await expect(repository.putIfNotExists(entity)).rejects.toMatchObject({
        code: 'DB_CONFLICT',
        status: 409,
        contexts: [
          {
            entityType: 'TEST',
            pk: 'USER#123',
            sk: 'PROFILE',
          },
        ],
        originalError,
      });
    });

    it('should normalize unexpected DynamoDB errors', async () => {
      vi.mocked(client.send).mockRejectedValue({
        name: 'ProvisionedThroughputExceededException',
      });

      await expect(repository.putIfNotExists(entity)).rejects.toMatchObject({
        code: 'DB_THROUGHPUT_EXCEEDED',
        status: 503,
      });
    });
  });

  describe('buildCreate', () => {
    it('should build a conditional transaction Put operation', () => {
      const result = repository.buildCreate(entity);

      expect(result).toEqual({
        context: {
          entityType: 'TEST',
          pk: 'USER#123',
          sk: 'PROFILE',
        },
        transactItem: {
          Put: {
            TableName: 'test-table',
            Item: entity,
            ConditionExpression:
              'attribute_not_exists(PK) AND attribute_not_exists(SK)',
          },
        },
      });
    });

    it('should reject entities with an invalid entityType', () => {
      const invalidEntity = {
        ...entity,
        entityType: 'OTHER',
      };

      expect(() => repository.buildCreate(invalidEntity)).toThrow(
        BadRequestError,
      );
    });
  });
});
