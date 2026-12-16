import { BadRequestError } from '../errors/bad-request.error.js';
import { ConflictError } from '../errors/conflict.error.js';
import { DynamodbError } from '../errors/dynamodb.error.js';
import type { DynamodbEntity } from '../entity/dynamodb-entity.interface.js';
import type { HardDeletableEntity } from '../entity/hard-deletable-entity.interface.js';
import type { SoftDeletableEntity } from '../entity/soft-deletable-entity.interface.js';
import type { TimestampedEntity } from '../entity/timestamped-entity.interface.js';
import type { VersionedEntity } from '../entity/versioned-entity.interface.js';
import type { LifecycleUpdate } from '../types/dynamodb-update.type.js';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DynamodbBaseRepository } from './dynamodb-base.repository.js';

interface TestEntity
  extends
    DynamodbEntity,
    VersionedEntity,
    TimestampedEntity,
    SoftDeletableEntity,
    HardDeletableEntity {
  name: string;
}

class TestRepository extends DynamodbBaseRepository<TestEntity> {
  protected readonly entityType = 'TEST';
}

const MOCK_TIMESTAMP = 1_700_000_000_000;
const MOCK_DELETION_TIMESTAMP = 1_750_000_000_000;
const MOCK_TTL = 1_800_000_000;
const MOCK_EXPIRY_DATE = 1_750_000_000_000;

const MOCK_ACTIVE_ENTITY: TestEntity = {
  PK: 'USER#123',
  SK: 'PROFILE',
  entityType: 'TEST',
  name: 'Test User',
  version: 2,
  createdAt: 1_600_000_000_000,
  updatedAt: MOCK_TIMESTAMP,
};

const MOCK_DELETED_ENTITY: TestEntity = {
  ...MOCK_ACTIVE_ENTITY,
  version: 3,
  updatedAt: MOCK_TIMESTAMP,
  deletedAt: MOCK_DELETION_TIMESTAMP,
  ttl: MOCK_TTL,
  expiryDate: MOCK_EXPIRY_DATE,
};

describe('DynamodbBaseRepository - Lifecycle', () => {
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

  describe('softDelete', () => {
    describe('successful lifecycle updates', () => {
      it('should soft-delete an active entity', async () => {
        const change: LifecycleUpdate<TestEntity> = {
          version: 3,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: MOCK_DELETION_TIMESTAMP,
          ttl: MOCK_TTL,
          expiryDate: MOCK_EXPIRY_DATE,
        };

        vi.mocked(client.send).mockResolvedValue({
          Attributes: MOCK_DELETED_ENTITY,
        } as never);

        const result = await repository.softDelete(
          'USER#123',
          'PROFILE',
          change,
          2,
        );

        expect(result).toEqual(MOCK_DELETED_ENTITY);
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
              'attribute_exists(PK) AND attribute_exists(SK) AND version = :expectedVersion AND attribute_not_exists(deletedAt)',
            ReturnValues: 'ALL_NEW',
          },
        });

        const updateCommand = command as UpdateCommand;

        expect(updateCommand.input.ExpressionAttributeValues).toMatchObject({
          ':expectedVersion': 2,
        });
      });

      it('should set the supplied version and timestamps', async () => {
        const change: LifecycleUpdate<TestEntity> = {
          version: 3,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: MOCK_DELETION_TIMESTAMP,
          ttl: MOCK_TTL,
          expiryDate: MOCK_EXPIRY_DATE,
        };

        vi.mocked(client.send).mockResolvedValue({
          Attributes: MOCK_DELETED_ENTITY,
        } as never);

        await repository.softDelete('USER#123', 'PROFILE', change, 2);

        const command = vi.mocked(client.send).mock
          .calls[0][0] as UpdateCommand;

        const names = command.input.ExpressionAttributeNames!;
        const values = command.input.ExpressionAttributeValues!;

        const expectedValues = [
          ['version', 3],
          ['updatedAt', MOCK_TIMESTAMP],
          ['deletedAt', MOCK_DELETION_TIMESTAMP],
        ] as const;

        for (const [field, expectedValue] of expectedValues) {
          const namePlaceholder = Object.entries(names).find(
            ([, value]) => value === field,
          )?.[0];

          const valuePlaceholder = Object.entries(values).find(
            ([, value]) => value === expectedValue,
          )?.[0];

          expect(namePlaceholder).toBeDefined();
          expect(valuePlaceholder).toBeDefined();

          expect(command.input.UpdateExpression).toContain(
            `${namePlaceholder} = ${valuePlaceholder}`,
          );
        }
      });

      it('should set TTL and expiry metadata together', async () => {
        const change: LifecycleUpdate<TestEntity> = {
          version: 3,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: MOCK_DELETION_TIMESTAMP,
          ttl: MOCK_TTL,
          expiryDate: MOCK_EXPIRY_DATE,
        };

        vi.mocked(client.send).mockResolvedValue({
          Attributes: MOCK_DELETED_ENTITY,
        } as never);

        await repository.softDelete('USER#123', 'PROFILE', change, 2);

        const command = vi.mocked(client.send).mock
          .calls[0][0] as UpdateCommand;

        expect(command.input.ExpressionAttributeValues).toMatchObject({
          ':expectedVersion': 2,
        });

        const values = Object.values(command.input.ExpressionAttributeValues!);

        expect(values).toContain(MOCK_TTL);
        expect(values).toContain(MOCK_EXPIRY_DATE);
      });

      it('should not mutate the supplied changes object', async () => {
        const change: LifecycleUpdate<TestEntity> = {
          version: 3,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: MOCK_DELETION_TIMESTAMP,
          ttl: MOCK_TTL,
          expiryDate: MOCK_EXPIRY_DATE,
        };

        const originalChange = { ...change };

        vi.mocked(client.send).mockResolvedValue({
          Attributes: MOCK_DELETED_ENTITY,
        } as never);

        await repository.softDelete('USER#123', 'PROFILE', change, 2);

        expect(change).toEqual(originalChange);
      });
    });

    describe('input validation', () => {
      it('should reject an update without deletedAt', async () => {
        const change = {
          version: 3,
          updatedAt: MOCK_TIMESTAMP,
          ttl: MOCK_TTL,
          expiryDate: MOCK_EXPIRY_DATE,
        } as LifecycleUpdate<TestEntity>;

        await expect(
          repository.softDelete('USER#123', 'PROFILE', change, 2),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      });

      it.each([undefined, NaN, Infinity, -Infinity, 'invalid'])(
        'should reject an invalid deletedAt value: %s',
        async (deletedAt) => {
          const change = {
            version: 3,
            updatedAt: MOCK_TIMESTAMP,
            deletedAt,
            ttl: MOCK_TTL,
            expiryDate: MOCK_EXPIRY_DATE,
          } as unknown as LifecycleUpdate<TestEntity>;

          await expect(
            repository.softDelete('USER#123', 'PROFILE', change, 2),
          ).rejects.toBeInstanceOf(BadRequestError);

          expect(client.send).not.toHaveBeenCalled();
        },
      );

      it('should reject business-field updates', async () => {
        const change = {
          name: 'Changed Name',
          version: 3,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: MOCK_DELETION_TIMESTAMP,
          ttl: MOCK_TTL,
          expiryDate: MOCK_EXPIRY_DATE,
        } as unknown as LifecycleUpdate<TestEntity>;

        await expect(
          repository.softDelete('USER#123', 'PROFILE', change, 2),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      });
    });
  });

  describe('restore', () => {
    describe('successful lifecycle updates', () => {
      it('should restore a deleted entity', async () => {
        const change: LifecycleUpdate<TestEntity> = {
          version: 4,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: undefined,
          ttl: undefined,
          expiryDate: undefined,
        };

        vi.mocked(client.send).mockResolvedValue({
          Attributes: MOCK_ACTIVE_ENTITY,
        } as never);

        const result = await repository.restore(
          'USER#123',
          'PROFILE',
          change,
          3,
        );

        expect(result).toEqual(MOCK_ACTIVE_ENTITY);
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
              'attribute_exists(PK) AND attribute_exists(SK) AND version = :expectedVersion AND attribute_exists(deletedAt)',
            ReturnValues: 'ALL_NEW',
          },
        });
      });

      it('should remove deletedAt when restoring an entity', async () => {
        const change: LifecycleUpdate<TestEntity> = {
          version: 4,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: undefined,
          ttl: undefined,
          expiryDate: undefined,
        };

        vi.mocked(client.send).mockResolvedValue({
          Attributes: MOCK_ACTIVE_ENTITY,
        } as never);

        await repository.restore('USER#123', 'PROFILE', change, 3);

        const command = vi.mocked(client.send).mock
          .calls[0][0] as UpdateCommand;

        const names = command.input.ExpressionAttributeNames!;
        const namePlaceholder = Object.entries(names).find(
          ([, value]) => value === 'deletedAt',
        )?.[0];

        expect(namePlaceholder).toBeDefined();

        expect(command.input.UpdateExpression).toContain(
          `REMOVE ${namePlaceholder}`,
        );
      });

      it('should remove TTL and expiry metadata together', async () => {
        const change: LifecycleUpdate<TestEntity> = {
          version: 4,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: undefined,
          ttl: undefined,
          expiryDate: undefined,
        };

        vi.mocked(client.send).mockResolvedValue({
          Attributes: MOCK_ACTIVE_ENTITY,
        } as never);

        await repository.restore('USER#123', 'PROFILE', change, 3);

        const command = vi.mocked(client.send).mock
          .calls[0][0] as UpdateCommand;

        const names = command.input.ExpressionAttributeNames!;

        const ttlPlaceholder = Object.entries(names).find(
          ([, value]) => value === 'ttl',
        )?.[0];

        const expiryPlaceholder = Object.entries(names).find(
          ([, value]) => value === 'expiryDate',
        )?.[0];

        const removeClause =
          command.input.UpdateExpression!.split(' REMOVE ')[1];

        expect(ttlPlaceholder).toBeDefined();
        expect(expiryPlaceholder).toBeDefined();
        expect(removeClause).toBeDefined();
        expect(removeClause!.split(', ')).toEqual(
          expect.arrayContaining([
            Object.entries(names).find(
              ([, value]) => value === 'deletedAt',
            )?.[0],
            ttlPlaceholder,
            expiryPlaceholder,
          ]),
        );
      });

      it('should not mutate the supplied changes object', async () => {
        const change: LifecycleUpdate<TestEntity> = {
          version: 4,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: undefined,
          ttl: undefined,
          expiryDate: undefined,
        };

        const originalChange = { ...change };

        vi.mocked(client.send).mockResolvedValue({
          Attributes: MOCK_ACTIVE_ENTITY,
        } as never);

        await repository.restore('USER#123', 'PROFILE', change, 3);

        expect(change).toEqual(originalChange);
      });
    });

    describe('input validation', () => {
      it('should reject an update without deletedAt', async () => {
        const change = {
          version: 4,
          updatedAt: MOCK_TIMESTAMP,
          ttl: undefined,
          expiryDate: undefined,
        } as LifecycleUpdate<TestEntity>;

        await expect(
          repository.restore('USER#123', 'PROFILE', change, 3),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      });

      it('should reject a deletedAt value other than undefined', async () => {
        const change: LifecycleUpdate<TestEntity> = {
          version: 4,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: MOCK_DELETION_TIMESTAMP,
          ttl: undefined,
          expiryDate: undefined,
        };

        await expect(
          repository.restore('USER#123', 'PROFILE', change, 3),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      });

      it('should reject business-field updates', async () => {
        const change = {
          name: 'Changed Name',
          version: 4,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: undefined,
          ttl: undefined,
          expiryDate: undefined,
        } as unknown as LifecycleUpdate<TestEntity>;

        await expect(
          repository.restore('USER#123', 'PROFILE', change, 3),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      });
    });
  });

  describe('shared lifecycle validation', () => {
    it.each([0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER])(
      'should reject an invalid expected version: %s',
      async (expectedVersion) => {
        const change: LifecycleUpdate<TestEntity> = {
          version: 3,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: MOCK_DELETION_TIMESTAMP,
          ttl: undefined,
          expiryDate: undefined,
        };

        await expect(
          repository.softDelete('USER#123', 'PROFILE', change, expectedVersion),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      },
    );

    it.each([undefined, 0, -1, 1.5, NaN, Infinity])(
      'should reject an invalid next version: %s',
      async (version) => {
        const change = {
          version,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: MOCK_DELETION_TIMESTAMP,
          ttl: undefined,
          expiryDate: undefined,
        } as unknown as LifecycleUpdate<TestEntity>;

        await expect(
          repository.softDelete('USER#123', 'PROFILE', change, 2),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      },
    );

    it.each([undefined, NaN, Infinity, -Infinity, 'invalid'])(
      'should reject an invalid updatedAt value: %s',
      async (updatedAt) => {
        const change = {
          version: 3,
          updatedAt,
          deletedAt: MOCK_DELETION_TIMESTAMP,
          ttl: undefined,
          expiryDate: undefined,
        } as unknown as LifecycleUpdate<TestEntity>;

        await expect(
          repository.softDelete('USER#123', 'PROFILE', change, 2),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      },
    );

    it.each([
      { ttl: MOCK_TTL },
      { expiryDate: MOCK_EXPIRY_DATE },
      { ttl: undefined },
      { expiryDate: undefined },
      { ttl: 'invalid', expiryDate: MOCK_EXPIRY_DATE },
      { ttl: MOCK_TTL, expiryDate: 'invalid' },
    ])('should reject invalid deletion metadata: %o', async (metadata) => {
      const change = {
        version: 3,
        updatedAt: MOCK_TIMESTAMP,
        deletedAt: MOCK_DELETION_TIMESTAMP,
        ...metadata,
      } as unknown as LifecycleUpdate<TestEntity>;

      await expect(
        repository.softDelete('USER#123', 'PROFILE', change, 2),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });
  });

  describe('error handling', () => {
    it.each([
      {
        action: 'softDelete',
        invoke: (change: LifecycleUpdate<TestEntity>) =>
          repository.softDelete('USER#123', 'PROFILE', change, 2),
        change: {
          version: 3,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: MOCK_DELETION_TIMESTAMP,
          ttl: MOCK_TTL,
          expiryDate: MOCK_EXPIRY_DATE,
        } as LifecycleUpdate<TestEntity>,
      },
      {
        action: 'restore',
        invoke: (change: LifecycleUpdate<TestEntity>) =>
          repository.restore('USER#123', 'PROFILE', change, 2),
        change: {
          version: 3,
          updatedAt: MOCK_TIMESTAMP,
          deletedAt: undefined,
          ttl: undefined,
          expiryDate: undefined,
        } as LifecycleUpdate<TestEntity>,
      },
    ])(
      'should convert ConditionalCheckFailedException into ConflictError during $action',
      async ({ invoke, change }) => {
        const originalError = Object.assign(
          new Error('The conditional request failed'),
          {
            name: 'ConditionalCheckFailedException',
          },
        );

        vi.mocked(client.send).mockRejectedValue(originalError);

        const promise = invoke(change);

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
      },
    );

    it('should throw DynamodbError when no attributes are returned', async () => {
      const change: LifecycleUpdate<TestEntity> = {
        version: 3,
        updatedAt: MOCK_TIMESTAMP,
        deletedAt: MOCK_DELETION_TIMESTAMP,
        ttl: MOCK_TTL,
        expiryDate: MOCK_EXPIRY_DATE,
      };

      vi.mocked(client.send).mockResolvedValue({} as never);

      await expect(
        repository.softDelete('USER#123', 'PROFILE', change, 2),
      ).rejects.toMatchObject({
        code: 'DB_UNKNOWN',
      });
    });

    it('should normalize unexpected errors', async () => {
      const change: LifecycleUpdate<TestEntity> = {
        version: 3,
        updatedAt: MOCK_TIMESTAMP,
        deletedAt: MOCK_DELETION_TIMESTAMP,
        ttl: MOCK_TTL,
        expiryDate: MOCK_EXPIRY_DATE,
      };

      vi.mocked(client.send).mockRejectedValue(
        new Error('Unexpected database failure'),
      );

      await expect(
        repository.softDelete('USER#123', 'PROFILE', change, 2),
      ).rejects.toBeInstanceOf(DynamodbError);
    });

    it('should reject an unexpected entityType in the returned entity', async () => {
      const change: LifecycleUpdate<TestEntity> = {
        version: 3,
        updatedAt: MOCK_TIMESTAMP,
        deletedAt: MOCK_DELETION_TIMESTAMP,
        ttl: MOCK_TTL,
        expiryDate: MOCK_EXPIRY_DATE,
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: {
          ...MOCK_DELETED_ENTITY,
          entityType: 'UNEXPECTED',
        },
      } as never);

      await expect(
        repository.softDelete('USER#123', 'PROFILE', change, 2),
      ).rejects.toMatchObject({
        code: 'DB_UNKNOWN',
      });
    });
  });
});
