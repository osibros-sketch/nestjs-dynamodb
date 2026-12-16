import { BadRequestError } from '../errors/bad-request.error.js';
import { ConflictError } from '../errors/conflict.error.js';
import { DynamodbError } from '../errors/dynamodb.error.js';
import type { DynamodbEntity } from '../entity/dynamodb-entity.interface.js';
import type { TimestampedEntity } from '../entity/timestamped-entity.interface.js';
import type { VersionedEntity } from '../entity/versioned-entity.interface.js';
import type {
  AtomicUpdate,
  VersionedUpdate,
} from '../types/dynamodb-update.type.js';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DynamodbBaseRepository } from './dynamodb-base.repository.js';

interface TestEntity
  extends DynamodbEntity, VersionedEntity, TimestampedEntity {
  name: string;
  age: number;
}

class TestRepository extends DynamodbBaseRepository<TestEntity> {
  protected readonly entityType = 'TEST';
}

const MOCK_TIMESTAMP = 1_700_000_000_000;

const MOCK_ENTITY: TestEntity = {
  PK: 'USER#123',
  SK: 'PROFILE',
  entityType: 'TEST',
  name: 'Updated Name',
  age: 31,
  version: 2,
  createdAt: 1_600_000_000_000,
  updatedAt: MOCK_TIMESTAMP,
};

describe('DynamodbBaseRepository - Update', () => {
  let client: DynamoDBDocumentClient;
  let repository: TestRepository;

  beforeEach(() => {
    client = {
      send: vi.fn(),
    } as unknown as DynamoDBDocumentClient;

    repository = new TestRepository(client, {
      tableName: 'test-table',
      maxAttempts: 3,
      retryMode: 'standard',
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('successful updates', () => {
    it('should update an entity atomically and return the updated entity', async () => {
      const change: AtomicUpdate<TestEntity> = {
        name: 'Updated Name',
        age: 31,
        updatedAt: MOCK_TIMESTAMP,
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      const result = await repository.updateAtomic(
        'USER#123',
        'PROFILE',
        change,
      );

      expect(result).toEqual(MOCK_ENTITY);
      expect(client.send).toHaveBeenCalledTimes(1);

      const command = vi.mocked(client.send).mock.calls[0][0];

      expect(command).toBeInstanceOf(UpdateCommand);
      expect(command).toMatchObject({
        input: {
          TableName: 'test-table',
          Key: {
            PK: 'USER#123',
            SK: 'PROFILE',
          },
          ConditionExpression: 'attribute_exists(PK) AND attribute_exists(SK)',
          ReturnValues: 'ALL_NEW',
        },
      });
    });

    it('should increment the version atomically', async () => {
      const change: AtomicUpdate<TestEntity> = {
        name: 'Updated Name',
        updatedAt: MOCK_TIMESTAMP,
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      await repository.updateAtomic('USER#123', 'PROFILE', change);

      const command = vi.mocked(client.send).mock.calls[0][0] as UpdateCommand;

      expect(command.input.UpdateExpression).toContain(
        '#version = if_not_exists(#version, :zero) + :one',
      );

      expect(command.input.ExpressionAttributeNames).toMatchObject({
        '#version': 'version',
      });

      expect(command.input.ExpressionAttributeValues).toMatchObject({
        ':zero': 0,
        ':one': 1,
      });
    });

    it('should use the supplied updatedAt timestamp', async () => {
      const change: AtomicUpdate<TestEntity> = {
        name: 'Updated Name',
        updatedAt: MOCK_TIMESTAMP,
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      await repository.updateAtomic('USER#123', 'PROFILE', change);

      const command = vi.mocked(client.send).mock.calls[0][0] as UpdateCommand;

      const names = command.input.ExpressionAttributeNames!;
      const values = command.input.ExpressionAttributeValues!;

      const timestampPlaceholder = Object.entries(names).find(
        ([, value]) => value === 'updatedAt',
      )?.[0];

      expect(timestampPlaceholder).toBeDefined();

      const valuePlaceholder = Object.entries(values).find(
        ([, value]) => value === MOCK_TIMESTAMP,
      )?.[0];

      expect(valuePlaceholder).toBeDefined();

      expect(command.input.UpdateExpression).toContain(
        `${timestampPlaceholder} = ${valuePlaceholder}`,
      );
    });

    it('should not mutate the supplied changes object', async () => {
      const change: AtomicUpdate<TestEntity> = {
        name: 'Updated Name',
        age: 31,
        updatedAt: MOCK_TIMESTAMP,
      };

      const originalChange = { ...change };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      await repository.updateAtomic('USER#123', 'PROFILE', change);

      expect(change).toEqual(originalChange);
    });
  });

  describe('versioned updates', () => {
    it('should update an entity when its current version matches the expected version', async () => {
      const change: VersionedUpdate<TestEntity> = {
        name: 'Updated Name',
        age: 31,
        version: 2,
        updatedAt: MOCK_TIMESTAMP,
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      const result = await repository.updateIfMatch(
        'USER#123',
        'PROFILE',
        change,
        1,
      );

      expect(result).toEqual(MOCK_ENTITY);
      expect(client.send).toHaveBeenCalledTimes(1);

      const command = vi.mocked(client.send).mock.calls[0][0];

      expect(command).toBeInstanceOf(UpdateCommand);
      expect(command).toMatchObject({
        input: {
          TableName: 'test-table',
          Key: {
            PK: 'USER#123',
            SK: 'PROFILE',
          },
          ConditionExpression:
            'attribute_exists(PK) AND attribute_exists(SK) AND version = :expectedVersion',
          ReturnValues: 'ALL_NEW',
        },
      });

      const updateCommand = command as UpdateCommand;

      const versionPlaceholder = Object.entries(
        updateCommand.input.ExpressionAttributeNames!,
      ).find(([, value]) => value === 'version')?.[0];

      expect(versionPlaceholder).toBeDefined();

      expect(updateCommand.input.UpdateExpression).toContain(
        `${versionPlaceholder} =`,
      );

      expect(updateCommand.input.ExpressionAttributeValues).toMatchObject({
        ':expectedVersion': 1,
      });
    });

    it('should use the supplied next version and updatedAt timestamp', async () => {
      const change: VersionedUpdate<TestEntity> = {
        name: 'Updated Name',
        version: 2,
        updatedAt: MOCK_TIMESTAMP,
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      await repository.updateIfMatch('USER#123', 'PROFILE', change, 1);

      const command = vi.mocked(client.send).mock.calls[0][0] as UpdateCommand;

      const names = command.input.ExpressionAttributeNames!;
      const values = command.input.ExpressionAttributeValues!;

      const versionPlaceholder = Object.entries(names).find(
        ([, value]) => value === 'version',
      )?.[0];

      const timestampPlaceholder = Object.entries(names).find(
        ([, value]) => value === 'updatedAt',
      )?.[0];

      const versionValuePlaceholder = Object.entries(values).find(
        ([, value]) => value === 2,
      )?.[0];

      const timestampValuePlaceholder = Object.entries(values).find(
        ([, value]) => value === MOCK_TIMESTAMP,
      )?.[0];

      expect(versionPlaceholder).toBeDefined();
      expect(timestampPlaceholder).toBeDefined();
      expect(versionValuePlaceholder).toBeDefined();
      expect(timestampValuePlaceholder).toBeDefined();

      expect(command.input.UpdateExpression).toContain(
        `${versionPlaceholder} = ${versionValuePlaceholder}`,
      );

      expect(command.input.UpdateExpression).toContain(
        `${timestampPlaceholder} = ${timestampValuePlaceholder}`,
      );
    });

    it('should not mutate the supplied changes object', async () => {
      const change: VersionedUpdate<TestEntity> = {
        name: 'Updated Name',
        age: 31,
        version: 2,
        updatedAt: MOCK_TIMESTAMP,
      };

      const originalChange = { ...change };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      await repository.updateIfMatch('USER#123', 'PROFILE', change, 1);

      expect(change).toEqual(originalChange);
    });
  });

  describe('input validation', () => {
    it('should reject an empty update', async () => {
      const change = {} as AtomicUpdate<TestEntity>;

      await expect(
        repository.updateAtomic('USER#123', 'PROFILE', change),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it('should reject an update containing only updatedAt', async () => {
      const change = {
        updatedAt: MOCK_TIMESTAMP,
      } as AtomicUpdate<TestEntity>;

      await expect(
        repository.updateAtomic('USER#123', 'PROFILE', change),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it('should reject an update without updatedAt', async () => {
      const change = {
        name: 'Updated Name',
      } as AtomicUpdate<TestEntity>;

      await expect(
        repository.updateAtomic('USER#123', 'PROFILE', change),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it.each([undefined, NaN, Infinity, -Infinity, 'invalid'])(
      'should reject an invalid updatedAt value: %s',
      async (updatedAt) => {
        const change = {
          name: 'Updated Name',
          updatedAt,
        } as unknown as AtomicUpdate<TestEntity>;

        await expect(
          repository.updateAtomic('USER#123', 'PROFILE', change),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      },
    );

    it.each([
      'PK',
      'SK',
      'entityType',
      'version',
      'createdAt',
      'deletedAt',
      'ttl',
      'expiryDate',
    ])('should reject updates to the managed field "%s"', async (field) => {
      const change = {
        name: 'Updated Name',
        updatedAt: MOCK_TIMESTAMP,
        [field]: 'invalid',
      } as unknown as AtomicUpdate<TestEntity>;

      await expect(
        repository.updateAtomic('USER#123', 'PROFILE', change),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });
  });

  describe('versioned update validation', () => {
    it('should reject an empty update', async () => {
      const change = {} as VersionedUpdate<TestEntity>;

      await expect(
        repository.updateIfMatch('USER#123', 'PROFILE', change, 1),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it('should reject an update containing only version and updatedAt', async () => {
      const change = {
        version: 2,
        updatedAt: MOCK_TIMESTAMP,
      } as VersionedUpdate<TestEntity>;

      await expect(
        repository.updateIfMatch('USER#123', 'PROFILE', change, 1),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it('should reject an update without version', async () => {
      const change = {
        name: 'Updated Name',
        updatedAt: MOCK_TIMESTAMP,
      } as VersionedUpdate<TestEntity>;

      await expect(
        repository.updateIfMatch('USER#123', 'PROFILE', change, 1),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it('should reject an update without updatedAt', async () => {
      const change = {
        name: 'Updated Name',
        version: 2,
      } as VersionedUpdate<TestEntity>;

      await expect(
        repository.updateIfMatch('USER#123', 'PROFILE', change, 1),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it.each([undefined, NaN, Infinity, -Infinity, 'invalid'])(
      'should reject an invalid updatedAt value: %s',
      async (updatedAt) => {
        const change = {
          name: 'Updated Name',
          version: 2,
          updatedAt,
        } as unknown as VersionedUpdate<TestEntity>;

        await expect(
          repository.updateIfMatch('USER#123', 'PROFILE', change, 1),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      },
    );

    it.each([undefined, 0, -1, 1.5, NaN, Infinity, 'invalid'])(
      'should reject an invalid next version: %s',
      async (version) => {
        const change = {
          name: 'Updated Name',
          version,
          updatedAt: MOCK_TIMESTAMP,
        } as unknown as VersionedUpdate<TestEntity>;

        await expect(
          repository.updateIfMatch('USER#123', 'PROFILE', change, 1),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      },
    );

    it.each([0, -1, 1.5, NaN, Infinity, 'invalid'])(
      'should reject an invalid expected version: %s',
      async (expectedVersion) => {
        const change: VersionedUpdate<TestEntity> = {
          name: 'Updated Name',
          version: 2,
          updatedAt: MOCK_TIMESTAMP,
        };

        await expect(
          repository.updateIfMatch(
            'USER#123',
            'PROFILE',
            change,
            expectedVersion as number,
          ),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      },
    );

    it.each([1, 3])(
      'should reject a next version that does not follow the expected version: %s',
      async (version) => {
        const change: VersionedUpdate<TestEntity> = {
          name: 'Updated Name',
          version,
          updatedAt: MOCK_TIMESTAMP,
        };

        await expect(
          repository.updateIfMatch('USER#123', 'PROFILE', change, 1),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      },
    );

    it.each([
      'PK',
      'SK',
      'entityType',
      'createdAt',
      'deletedAt',
      'ttl',
      'expiryDate',
    ])('should reject updates to the managed field "%s"', async (field) => {
      const change = {
        name: 'Updated Name',
        version: 2,
        updatedAt: MOCK_TIMESTAMP,
        [field]: 'invalid',
      } as unknown as VersionedUpdate<TestEntity>;

      await expect(
        repository.updateIfMatch('USER#123', 'PROFILE', change, 1),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it('should reject an expected version whose next version is unsafe', async () => {
      const expectedVersion = Number.MAX_SAFE_INTEGER;

      const change = {
        name: 'Updated Name',
        version: expectedVersion + 1,
        updatedAt: MOCK_TIMESTAMP,
      } as VersionedUpdate<TestEntity>;

      await expect(
        repository.updateIfMatch(
          'USER#123',
          'PROFILE',
          change,
          expectedVersion,
        ),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it('should convert ConditionalCheckFailedException into ConflictError', async () => {
      const change: AtomicUpdate<TestEntity> = {
        name: 'Updated Name',
        updatedAt: MOCK_TIMESTAMP,
      };

      const originalError = Object.assign(
        new Error('The conditional request failed'),
        {
          name: 'ConditionalCheckFailedException',
        },
      );

      vi.mocked(client.send).mockRejectedValue(originalError);

      const promise = repository.updateAtomic('USER#123', 'PROFILE', change);

      await expect(promise).rejects.toBeInstanceOf(ConflictError);
      await expect(promise).rejects.toMatchObject({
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

    it('should throw DynamodbError when no attributes are returned', async () => {
      const change: AtomicUpdate<TestEntity> = {
        name: 'Updated Name',
        updatedAt: MOCK_TIMESTAMP,
      };

      vi.mocked(client.send).mockResolvedValue({} as never);

      await expect(
        repository.updateAtomic('USER#123', 'PROFILE', change),
      ).rejects.toMatchObject({
        code: 'DB_UNKNOWN',
      });
    });

    it('should normalize unexpected errors', async () => {
      const change: AtomicUpdate<TestEntity> = {
        name: 'Updated Name',
        updatedAt: MOCK_TIMESTAMP,
      };

      vi.mocked(client.send).mockRejectedValue(
        new Error('Unexpected database failure'),
      );

      await expect(
        repository.updateAtomic('USER#123', 'PROFILE', change),
      ).rejects.toBeInstanceOf(DynamodbError);
    });

    it('should reject an unexpected entityType in the returned entity', async () => {
      const change: AtomicUpdate<TestEntity> = {
        name: 'Updated Name',
        updatedAt: MOCK_TIMESTAMP,
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: {
          ...MOCK_ENTITY,
          entityType: 'UNEXPECTED',
        },
      } as never);

      await expect(
        repository.updateAtomic('USER#123', 'PROFILE', change),
      ).rejects.toMatchObject({
        code: 'DB_UNKNOWN',
      });
    });

    it('should convert ConditionalCheckFailedException into ConflictError', async () => {
      const change: VersionedUpdate<TestEntity> = {
        name: 'Updated Name',
        version: 2,
        updatedAt: MOCK_TIMESTAMP,
      };

      const originalError = Object.assign(
        new Error('The conditional request failed'),
        {
          name: 'ConditionalCheckFailedException',
        },
      );

      vi.mocked(client.send).mockRejectedValue(originalError);

      const promise = repository.updateIfMatch(
        'USER#123',
        'PROFILE',
        change,
        1,
      );

      await expect(promise).rejects.toBeInstanceOf(ConflictError);
      await expect(promise).rejects.toMatchObject({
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

    it('should throw DynamodbError when no attributes are returned', async () => {
      const change: VersionedUpdate<TestEntity> = {
        name: 'Updated Name',
        version: 2,
        updatedAt: MOCK_TIMESTAMP,
      };

      vi.mocked(client.send).mockResolvedValue({} as never);

      await expect(
        repository.updateIfMatch('USER#123', 'PROFILE', change, 1),
      ).rejects.toMatchObject({
        code: 'DB_UNKNOWN',
      });
    });

    it('should normalize unexpected errors', async () => {
      const change: VersionedUpdate<TestEntity> = {
        name: 'Updated Name',
        version: 2,
        updatedAt: MOCK_TIMESTAMP,
      };

      vi.mocked(client.send).mockRejectedValue(
        new Error('Unexpected database failure'),
      );

      await expect(
        repository.updateIfMatch('USER#123', 'PROFILE', change, 1),
      ).rejects.toBeInstanceOf(DynamodbError);
    });

    it('should reject an unexpected entityType in the returned entity', async () => {
      const change: VersionedUpdate<TestEntity> = {
        name: 'Updated Name',
        version: 2,
        updatedAt: MOCK_TIMESTAMP,
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: {
          ...MOCK_ENTITY,
          entityType: 'UNEXPECTED',
        },
      } as never);

      await expect(
        repository.updateIfMatch('USER#123', 'PROFILE', change, 1),
      ).rejects.toMatchObject({
        code: 'DB_UNKNOWN',
      });
    });
  });
});
