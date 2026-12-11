import { DynamodbError } from './dynamodb.error.js';
import type { ErrorCode } from './error-code.type.js';

interface ErrorMapping {
  code: ErrorCode;
  status?: number;
}

const ERROR_MAPPINGS: Readonly<Record<string, ErrorMapping>> = {
  ResourceNotFoundException: {
    code: 'DB_NOT_FOUND',
    status: 404,
  },

  ProvisionedThroughputExceededException: {
    code: 'DB_THROUGHPUT_EXCEEDED',
    status: 503,
  },

  ThrottlingException: {
    code: 'DB_THROUGHPUT_EXCEEDED',
    status: 503,
  },

  RequestLimitExceeded: {
    code: 'DB_THROUGHPUT_EXCEEDED',
    status: 503,
  },

  Throttling: {
    code: 'DB_THROUGHPUT_EXCEEDED',
    status: 503,
  },

  RequestTimeout: {
    code: 'DB_TIMEOUT',
    status: 504,
  },

  RequestTimeoutException: {
    code: 'DB_TIMEOUT',
    status: 504,
  },

  TimeoutError: {
    code: 'DB_TIMEOUT',
    status: 504,
  },

  ValidationException: {
    code: 'DB_VALIDATION',
    status: 400,
  },

  TransactionCanceledException: {
    code: 'DB_CANCELLED',
  },

  TransactionConflictException: {
    code: 'DB_CONFLICT',
    status: 409,
  },
};

/**
 * Extracts an error name without assuming that the supplied
 * value is an Error instance.
 */
function getErrorName(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) {
    return undefined;
  }

  const name = Reflect.get(error, 'name');

  return typeof name === 'string' ? name : undefined;
}

/**
 * Normalizes an AWS SDK / DynamoDB error into a DatabaseError.
 *
 * Operation-specific failures should be interpreted by the
 * component executing the operation before calling this function.
 *
 * For example, ConditionalCheckFailedException can represent:
 * - An entity creation conflict.
 * - An optimistic concurrency conflict.
 * - A failed condition that should return null.
 * - A missing entity during a conditional delete.
 *
 * Therefore, it is deliberately not classified globally here.
 */
export function normalizeDynamodbError(
  error: unknown,
  fallbackMessage = 'DynamoDB operation failed',
): DynamodbError {
  if (error instanceof DynamodbError) {
    return error;
  }

  const errorName = getErrorName(error);
  const mapping = errorName ? ERROR_MAPPINGS[errorName] : undefined;

  if (!mapping) {
    return new DynamodbError(fallbackMessage, 'DB_UNKNOWN', undefined, error);
  }

  return new DynamodbError(
    fallbackMessage,
    mapping.code,
    mapping.status,
    error,
  );
}
