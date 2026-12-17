import { Logger } from '@nestjs/common';
import { TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_TRANSACTION_ITEMS } from '../constants/dynamodb.constants.js';
import { BadRequestError } from '../errors/bad-request.error.js';
import { ConflictError } from '../errors/conflict.error.js';
import { DynamodbError } from '../errors/dynamodb.error.js';
import type { TransactOperation } from './interfaces/transact-operation.interface.js';
import { DynamodbTransactOrchestrator } from './dynamodb-transact.orchestrator.js';

describe('DynamodbTransactOrchestrator', () => {
  let orchestrator: DynamodbTransactOrchestrator;
  let client: DynamoDBDocumentClient;
  let send: ReturnType<typeof vi.fn>;

  function createOperation(
    pk: string,
    sk: string,
    entityType = 'TEST',
  ): TransactOperation {
    return {
      context: { entityType, pk, sk },
      transactItem: {
        Put: {
          TableName: 'test-table',
          Item: {
            PK: pk,
            SK: sk,
            entityType,
          },
          ConditionExpression: 'attribute_not_exists(PK)',
        },
      },
    };
  }

  function createNamedError(
    name: string,
    properties: Record<string, unknown> = {},
  ): Error {
    return Object.assign(new Error(name), { name, ...properties });
  }

  beforeEach(() => {
    send = vi.fn();

    client = {
      send,
    } as unknown as DynamoDBDocumentClient;

    orchestrator = new DynamodbTransactOrchestrator(client);

    vi.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, 'verbose').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('execute', () => {
    it('should do nothing when no operations are provided', async () => {
      await orchestrator.execute([]);

      expect(send).not.toHaveBeenCalled();
    });

    it('should reject transactions exceeding the maximum number of operations', async () => {
      const operations = Array.from(
        { length: MAX_TRANSACTION_ITEMS + 1 },
        (_, index) => createOperation(`PK#${index}`, 'SK#1'),
      );

      await expect(orchestrator.execute(operations)).rejects.toThrow(
        BadRequestError,
      );

      expect(send).not.toHaveBeenCalled();
    });

    it('should reject duplicate operations targeting the same entity', async () => {
      const operations = [
        createOperation('PK#1', 'SK#1'),
        createOperation('PK#1', 'SK#1'),
      ];

      await expect(orchestrator.execute(operations)).rejects.toThrow(
        BadRequestError,
      );

      expect(send).not.toHaveBeenCalled();
    });

    it('should allow operations targeting different sort keys under the same partition key', async () => {
      send.mockResolvedValue({});

      const operations = [
        createOperation('PK#1', 'SK#1'),
        createOperation('PK#1', 'SK#2'),
      ];

      await expect(orchestrator.execute(operations)).resolves.toBeUndefined();

      expect(send).toHaveBeenCalledTimes(1);
    });

    it('should allow operations targeting the same sort key under different partition keys', async () => {
      send.mockResolvedValue({});

      const operations = [
        createOperation('PK#1', 'SK#1'),
        createOperation('PK#2', 'SK#1'),
      ];

      await expect(orchestrator.execute(operations)).resolves.toBeUndefined();

      expect(send).toHaveBeenCalledTimes(1);
    });

    it('should execute a transaction successfully', async () => {
      send.mockResolvedValue({});

      const operations = [
        createOperation('PK#1', 'SK#1'),
        createOperation('PK#2', 'SK#2'),
      ];

      await expect(orchestrator.execute(operations)).resolves.toBeUndefined();

      expect(send).toHaveBeenCalledTimes(1);

      const command = send.mock.calls[0][0];

      expect(command).toBeInstanceOf(TransactWriteCommand);
      expect(command.input).toEqual({
        TransactItems: operations.map((operation) => operation.transactItem),
      });
    });
  });

  describe('error handling', () => {
    it('should rethrow an existing DynamodbError unchanged', async () => {
      const error = new DynamodbError(
        'Existing database error',
        'DB_UNKNOWN',
        500,
      );

      send.mockRejectedValue(error);

      await expect(
        orchestrator.execute([createOperation('PK#1', 'SK#1')]),
      ).rejects.toBe(error);
    });

    describe('TransactionCanceledException', () => {
      it('should throw ConflictError with the context of the failed operation', async () => {
        const operations = [
          createOperation('PK#1', 'SK#1'),
          createOperation('PK#2', 'SK#2'),
          createOperation('PK#3', 'SK#3'),
        ];

        send.mockRejectedValue(
          createNamedError('TransactionCanceledException', {
            CancellationReasons: [
              { Code: 'None' },
              { Code: 'ConditionalCheckFailed' },
              { Code: 'None' },
            ],
          }),
        );

        try {
          await orchestrator.execute(operations);
          expect.fail('Expected ConflictError');
        } catch (error) {
          expect(error).toBeInstanceOf(ConflictError);
          expect((error as ConflictError).contexts).toEqual([
            operations[1].context,
          ]);
        }
      });

      it('should include the contexts of all operations with conditional failures', async () => {
        const operations = [
          createOperation('PK#1', 'SK#1'),
          createOperation('PK#2', 'SK#2'),
          createOperation('PK#3', 'SK#3'),
        ];

        send.mockRejectedValue(
          createNamedError('TransactionCanceledException', {
            CancellationReasons: [
              { Code: 'ConditionalCheckFailed' },
              { Code: 'None' },
              { Code: 'ConditionalCheckFailed' },
            ],
          }),
        );

        try {
          await orchestrator.execute(operations);
          expect.fail('Expected ConflictError');
        } catch (error) {
          expect(error).toBeInstanceOf(ConflictError);
          expect((error as ConflictError).contexts).toEqual([
            operations[0].context,
            operations[2].context,
          ]);
        }
      });

      it('should preserve operation indexes when malformed cancellation reasons are filtered out', async () => {
        const operations = [
          createOperation('PK#1', 'SK#1'),
          createOperation('PK#2', 'SK#2'),
        ];

        send.mockRejectedValue(
          createNamedError('TransactionCanceledException', {
            CancellationReasons: [null, { Code: 'ConditionalCheckFailed' }],
          }),
        );

        try {
          await orchestrator.execute(operations);
          expect.fail('Expected ConflictError');
        } catch (error) {
          expect(error).toBeInstanceOf(ConflictError);
          expect((error as ConflictError).contexts).toEqual([
            operations[1].context,
          ]);
        }
      });

      it('should fall back to all operation contexts when conditional failure indexes do not map to operations', async () => {
        const operations = [
          createOperation('PK#1', 'SK#1'),
          createOperation('PK#2', 'SK#2'),
        ];

        send.mockRejectedValue(
          createNamedError('TransactionCanceledException', {
            CancellationReasons: [
              { Code: 'None' },
              { Code: 'None' },
              { Code: 'ConditionalCheckFailed' },
            ],
          }),
        );

        try {
          await orchestrator.execute(operations);
          expect.fail('Expected ConflictError');
        } catch (error) {
          expect(error).toBeInstanceOf(ConflictError);
          expect((error as ConflictError).contexts).toEqual(
            operations.map((operation) => operation.context),
          );
        }
      });

      it('should normalize transaction conflicts as DB_CONFLICT', async () => {
        send.mockRejectedValue(
          createNamedError('TransactionCanceledException', {
            CancellationReasons: [
              { Code: 'None' },
              { Code: 'TransactionConflict' },
            ],
          }),
        );

        await expect(
          orchestrator.execute([
            createOperation('PK#1', 'SK#1'),
            createOperation('PK#2', 'SK#2'),
          ]),
        ).rejects.toMatchObject({
          code: 'DB_CONFLICT',
          message: 'Transaction conflict — retry recommended',
        });
      });

      it('should normalize other transaction cancellations as DB_CANCELLED', async () => {
        send.mockRejectedValue(
          createNamedError('TransactionCanceledException', {
            CancellationReasons: [
              { Code: 'None' },
              { Code: 'ValidationError' },
            ],
          }),
        );

        await expect(
          orchestrator.execute([createOperation('PK#1', 'SK#1')]),
        ).rejects.toMatchObject({
          code: 'DB_CANCELLED',
          message: 'Transaction cancelled',
        });
      });

      it('should normalize missing cancellation reasons as DB_CANCELLED', async () => {
        send.mockRejectedValue(
          createNamedError('TransactionCanceledException'),
        );

        await expect(
          orchestrator.execute([createOperation('PK#1', 'SK#1')]),
        ).rejects.toMatchObject({
          code: 'DB_CANCELLED',
        });
      });

      it('should prioritize conditional failures over transaction conflicts', async () => {
        const operations = [
          createOperation('PK#1', 'SK#1'),
          createOperation('PK#2', 'SK#2'),
        ];

        send.mockRejectedValue(
          createNamedError('TransactionCanceledException', {
            CancellationReasons: [
              { Code: 'ConditionalCheckFailed' },
              { Code: 'TransactionConflict' },
            ],
          }),
        );

        try {
          await orchestrator.execute(operations);
          expect.fail('Expected ConflictError');
        } catch (error) {
          expect(error).toBeInstanceOf(ConflictError);
          expect((error as ConflictError).contexts).toEqual([
            operations[0].context,
          ]);
        }
      });
    });

    it('should normalize throughput exceptions', async () => {
      const error = createNamedError('ProvisionedThroughputExceededException');

      send.mockRejectedValue(error);

      await expect(
        orchestrator.execute([createOperation('PK#1', 'SK#1')]),
      ).rejects.toMatchObject({
        code: 'DB_THROUGHPUT_EXCEEDED',
        status: 503,
        originalError: error,
      });
    });

    it('should normalize unexpected errors', async () => {
      const error = new Error('Unexpected failure');

      send.mockRejectedValue(error);

      await expect(
        orchestrator.execute([createOperation('PK#1', 'SK#1')]),
      ).rejects.toMatchObject({
        code: 'DB_UNKNOWN',
        originalError: error,
      });
    });
  });
});
