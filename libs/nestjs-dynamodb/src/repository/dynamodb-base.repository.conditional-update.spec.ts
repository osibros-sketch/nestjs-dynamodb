import { BadRequestError } from '../errors/bad-request.error.js';
import { DynamodbError } from '../errors/dynamodb.error.js';
import type { DynamodbEntity } from '../entity/dynamodb-entity.interface.js';
import type { TimestampedEntity } from '../entity/timestamped-entity.interface.js';
import type { VersionedEntity } from '../entity/versioned-entity.interface.js';
import type { UpdateClauseOptions } from '../util/dynamodb-update.util.js';
import { DynamoDBDocumentClient, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DynamodbBaseRepository } from './dynamodb-base.repository.js';

interface TestEntity
  extends DynamodbEntity, VersionedEntity, TimestampedEntity {
  name: string;
  age: number;
  status?: string;
  nickname?: string;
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
  status: 'ACTIVE',
  version: 2,
  createdAt: 1_600_000_000_000,
  updatedAt: MOCK_TIMESTAMP,
};

describe('DynamodbBaseRepository - Conditional Update', () => {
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
    it('should update an entity when the supplied condition is satisfied', async () => {
      const change: Partial<TestEntity> = {
        name: 'Updated Name',
        age: 31,
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      const result = await repository.updateIfCondition(
        'USER#123',
        'PROFILE',
        change,
        '#status = :expectedStatus',
        {
          ':expectedStatus': 'PENDING',
        },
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
          ConditionExpression: '#status = :expectedStatus',
          ReturnValues: 'ALL_NEW',
        },
      });

      const updateCommand = command as UpdateCommand;

      expect(updateCommand.input.ExpressionAttributeValues).toMatchObject({
        ':expectedStatus': 'PENDING',
      });
    });

    it('should increment the version when incrementVersion is enabled', async () => {
      const change: Partial<TestEntity> = {
        name: 'Updated Name',
      };

      const options: UpdateClauseOptions = {
        incrementVersion: true,
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      await repository.updateIfCondition(
        'USER#123',
        'PROFILE',
        change,
        'attribute_exists(PK)',
        undefined,
        options,
      );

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

    it('should support setIfNotExists', async () => {
      const change: Partial<TestEntity> = {
        name: 'Updated Name',
      };

      const options: UpdateClauseOptions = {
        setIfNotExists: {
          nickname: 'New User',
        },
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      await repository.updateIfCondition(
        'USER#123',
        'PROFILE',
        change,
        'attribute_exists(PK)',
        undefined,
        options,
      );

      const command = vi.mocked(client.send).mock.calls[0][0] as UpdateCommand;

      const names = command.input.ExpressionAttributeNames!;
      const values = command.input.ExpressionAttributeValues!;

      const nicknamePlaceholder = Object.entries(names).find(
        ([, value]) => value === 'nickname',
      )?.[0];

      const nicknameValuePlaceholder = Object.entries(values).find(
        ([, value]) => value === 'New User',
      )?.[0];

      expect(nicknamePlaceholder).toBeDefined();
      expect(nicknameValuePlaceholder).toBeDefined();

      expect(command.input.UpdateExpression).toContain(
        `${nicknamePlaceholder} = if_not_exists(${nicknamePlaceholder}, ${nicknameValuePlaceholder})`,
      );
    });

    it('should merge condition expression values with generated update values', async () => {
      const change: Partial<TestEntity> = {
        name: 'Updated Name',
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      await repository.updateIfCondition(
        'USER#123',
        'PROFILE',
        change,
        'version = :expectedVersion',
        {
          ':expectedVersion': 1,
        },
      );

      const command = vi.mocked(client.send).mock.calls[0][0] as UpdateCommand;

      expect(command.input.ExpressionAttributeValues).toMatchObject({
        ':expectedVersion': 1,
      });

      expect(
        Object.values(command.input.ExpressionAttributeValues ?? {}),
      ).toContain('Updated Name');
    });

    it('should not mutate the supplied changes object', async () => {
      const change: Partial<TestEntity> = {
        name: 'Updated Name',
        age: 31,
      };

      const originalChange = { ...change };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      await repository.updateIfCondition(
        'USER#123',
        'PROFILE',
        change,
        'attribute_exists(PK)',
      );

      expect(change).toEqual(originalChange);
    });
  });

  describe('condition handling', () => {
    it('should return null when the supplied condition is not satisfied', async () => {
      const change: Partial<TestEntity> = {
        name: 'Updated Name',
      };

      const conditionalError = Object.assign(
        new Error('The conditional request failed'),
        {
          name: 'ConditionalCheckFailedException',
        },
      );

      vi.mocked(client.send).mockRejectedValue(conditionalError);

      const result = await repository.updateIfCondition(
        'USER#123',
        'PROFILE',
        change,
        'attribute_exists(PK)',
      );

      expect(result).toBeNull();
      expect(client.send).toHaveBeenCalledTimes(1);
    });
  });

  describe('input validation', () => {
    it('should reject an empty update', async () => {
      await expect(
        repository.updateIfCondition(
          'USER#123',
          'PROFILE',
          {},
          'attribute_exists(PK)',
        ),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it('should reject an empty condition expression', async () => {
      await expect(
        repository.updateIfCondition(
          'USER#123',
          'PROFILE',
          { name: 'Updated Name' },
          '',
        ),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it('should reject a whitespace-only condition expression', async () => {
      await expect(
        repository.updateIfCondition(
          'USER#123',
          'PROFILE',
          { name: 'Updated Name' },
          '   ',
        ),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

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
        [field]: 'invalid',
      } as unknown as Partial<TestEntity>;

      await expect(
        repository.updateIfCondition(
          'USER#123',
          'PROFILE',
          change,
          'attribute_exists(PK)',
        ),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it.each([
      'PK',
      'SK',
      'entityType',
      'version',
      'createdAt',
      'deletedAt',
      'ttl',
      'expiryDate',
    ])(
      'should reject setIfNotExists updates to the managed field "%s"',
      async (field) => {
        const options: UpdateClauseOptions = {
          setIfNotExists: {
            [field]: 'invalid',
          },
        };

        await expect(
          repository.updateIfCondition(
            'USER#123',
            'PROFILE',
            { name: 'Updated Name' },
            'attribute_exists(PK)',
            undefined,
            options,
          ),
        ).rejects.toBeInstanceOf(BadRequestError);

        expect(client.send).not.toHaveBeenCalled();
      },
    );

    it('should reject conflicting expression attribute value placeholders', async () => {
      const change: Partial<TestEntity> = {
        name: 'Updated Name',
      };

      const options: UpdateClauseOptions = {
        incrementVersion: true,
      };

      await expect(
        repository.updateIfCondition(
          'USER#123',
          'PROFILE',
          change,
          'version = :zero',
          {
            ':zero': 99,
          },
          options,
        ),
      ).rejects.toBeInstanceOf(BadRequestError);

      expect(client.send).not.toHaveBeenCalled();
    });

    it('should allow version increments without explicitly supplying version', async () => {
      const change: Partial<TestEntity> = {
        name: 'Updated Name',
      };

      vi.mocked(client.send).mockResolvedValue({
        Attributes: MOCK_ENTITY,
      } as never);

      await repository.updateIfCondition(
        'USER#123',
        'PROFILE',
        change,
        'attribute_exists(PK)',
        undefined,
        {
          incrementVersion: true,
        },
      );

      expect(client.send).toHaveBeenCalledTimes(1);
    });
  });

  describe('error handling', () => {
    it('should throw DynamodbError when no attributes are returned', async () => {
      vi.mocked(client.send).mockResolvedValue({} as never);

      await expect(
        repository.updateIfCondition(
          'USER#123',
          'PROFILE',
          { name: 'Updated Name' },
          'attribute_exists(PK)',
        ),
      ).rejects.toMatchObject({
        code: 'DB_UNKNOWN',
      });
    });

    it('should normalize unexpected errors', async () => {
      vi.mocked(client.send).mockRejectedValue(
        new Error('Unexpected database failure'),
      );

      await expect(
        repository.updateIfCondition(
          'USER#123',
          'PROFILE',
          { name: 'Updated Name' },
          'attribute_exists(PK)',
        ),
      ).rejects.toBeInstanceOf(DynamodbError);
    });

    it('should reject an unexpected entityType in the returned entity', async () => {
      vi.mocked(client.send).mockResolvedValue({
        Attributes: {
          ...MOCK_ENTITY,
          entityType: 'UNEXPECTED',
        },
      } as never);

      await expect(
        repository.updateIfCondition(
          'USER#123',
          'PROFILE',
          { name: 'Updated Name' },
          'attribute_exists(PK)',
        ),
      ).rejects.toMatchObject({
        code: 'DB_UNKNOWN',
      });
    });
  });
});
