import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  TransactWriteCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';

import { DYNAMODB_DOCUMENT_CLIENT } from '../constants/dynamodb.tokens.js';
import { MAX_TRANSACTION_ITEMS } from '../constants/dynamodb.constants.js';
import { BadRequestError } from '../errors/bad-request.error.js';
import { ConflictError } from '../errors/conflict.error.js';
import { DynamodbError } from '../errors/dynamodb.error.js';
import { normalizeDynamodbError } from '../errors/dynamodb-error-normalizer.js';
import type { TransactOperation } from './interfaces/transact-operation.interface.js';
import { extractCancellationReasons } from './util/extract-cancellation-reasons.util.js';

@Injectable()
export class DynamodbTransactOrchestrator {
  protected readonly logger = new Logger(this.constructor.name);

  constructor(
    @Inject(DYNAMODB_DOCUMENT_CLIENT)
    protected readonly client: DynamoDBDocumentClient,
  ) {}

  /**
   * Executes a collection of DynamoDB transaction operations atomically.
   *
   * An empty collection is treated as a no-op.
   */
  async execute(operations: TransactOperation[]): Promise<void> {
    if (operations.length === 0) {
      return;
    }

    if (operations.length > MAX_TRANSACTION_ITEMS) {
      throw new BadRequestError(
        `Transaction cannot exceed ${MAX_TRANSACTION_ITEMS} items`,
      );
    }

    this.ensureNoDuplicateKeys(operations);

    try {
      await this.client.send(
        new TransactWriteCommand({
          TransactItems: operations.map((operation) => operation.transactItem),
        }),
      );

      this.logger.verbose(
        `Transaction executed successfully (${operations.length} operations)`,
      );
    } catch (error: unknown) {
      this.logger.error(
        `Transaction failed (${operations.length} operations)`,
        error instanceof Error ? error.stack : undefined,
      );

      this.normalizeAndThrow(error, operations);
    }
  }

  /**
   * Rejects transactions containing multiple operations targeting
   * the same entity.
   */
  private ensureNoDuplicateKeys(operations: TransactOperation[]): void {
    const seen = new Set<string>();

    for (const operation of operations) {
      const key = JSON.stringify([operation.context.pk, operation.context.sk]);

      if (seen.has(key)) {
        throw new BadRequestError(
          `Duplicate transaction operation detected for key: ${key}`,
        );
      }

      seen.add(key);
    }
  }

  /**
   * Converts transaction failures into library-specific errors.
   */
  private normalizeAndThrow(
    error: unknown,
    operations: TransactOperation[],
  ): never {
    if (error instanceof DynamodbError) {
      throw error;
    }

    const errorName = this.getErrorName(error);

    if (errorName === 'TransactionCanceledException') {
      const reasons = extractCancellationReasons(error);

      const conditionalFailures = reasons.filter(
        ({ reason }) => reason.Code === 'ConditionalCheckFailed',
      );

      if (conditionalFailures.length > 0) {
        const contexts = conditionalFailures.flatMap(({ index }) => {
          const operation = operations[index];

          return operation ? [operation.context] : [];
        });

        throw new ConflictError(
          contexts.length > 0
            ? contexts
            : operations.map((operation) => operation.context),
          error,
        );
      }

      const hasTransactionConflict = reasons.some(
        ({ reason }) => reason.Code === 'TransactionConflict',
      );

      if (hasTransactionConflict) {
        throw new DynamodbError(
          'Transaction conflict — retry recommended',
          'DB_CONFLICT',
          undefined,
          error,
        );
      }

      throw new DynamodbError(
        'Transaction cancelled',
        'DB_CANCELLED',
        undefined,
        error,
      );
    }

    throw normalizeDynamodbError(
      error,
      'Unexpected error during transaction execution',
    );
  }

  /**
   * Safely extracts an error name without assuming the supplied
   * value is an Error instance.
   */
  private getErrorName(error: unknown): string | undefined {
    if (typeof error !== 'object' || error === null) {
      return undefined;
    }

    const name = Reflect.get(error, 'name');

    return typeof name === 'string' ? name : undefined;
  }
}
