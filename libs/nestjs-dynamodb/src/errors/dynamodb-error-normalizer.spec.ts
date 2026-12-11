import { describe, expect, it } from 'vitest';

import { DynamodbError } from './dynamodb.error.js';
import { normalizeDynamodbError } from './dynamodb-error-normalizer.js';

describe('normalizeDynamodbError', () => {
  describe('AWS error mappings', () => {
    it.each([
      ['ResourceNotFoundException', 'DB_NOT_FOUND', 404],
      ['ProvisionedThroughputExceededException', 'DB_THROUGHPUT_EXCEEDED', 503],
      ['ThrottlingException', 'DB_THROUGHPUT_EXCEEDED', 503],
      ['RequestLimitExceeded', 'DB_THROUGHPUT_EXCEEDED', 503],
      ['Throttling', 'DB_THROUGHPUT_EXCEEDED', 503],
      ['RequestTimeout', 'DB_TIMEOUT', 504],
      ['RequestTimeoutException', 'DB_TIMEOUT', 504],
      ['TimeoutError', 'DB_TIMEOUT', 504],
      ['ValidationException', 'DB_VALIDATION', 400],
      ['TransactionCanceledException', 'DB_CANCELLED', undefined],
      ['TransactionConflictException', 'DB_CONFLICT', 409],
    ] as const)(
      'should normalize %s',
      (errorName, expectedCode, expectedStatus) => {
        const originalError = Object.assign(new Error('AWS operation failed'), {
          name: errorName,
        });

        const result = normalizeDynamodbError(originalError);

        expect(result).toBeInstanceOf(DynamodbError);
        expect(result).not.toBe(originalError);
        expect(result.code).toBe(expectedCode);
        expect(result.status).toBe(expectedStatus);
        expect(result.message).toBe('DynamoDB operation failed');
        expect(result.originalError).toBe(originalError);
        expect(result.cause).toBe(originalError);
      },
    );
  });

  describe('unknown errors', () => {
    it('should normalize an ordinary Error', () => {
      const originalError = new Error('Unexpected failure');

      const result = normalizeDynamodbError(originalError);

      expect(result).toBeInstanceOf(DynamodbError);
      expect(result.code).toBe('DB_UNKNOWN');
      expect(result.status).toBeUndefined();
      expect(result.message).toBe('DynamoDB operation failed');
      expect(result.originalError).toBe(originalError);
    });

    it('should use a custom fallback message', () => {
      const result = normalizeDynamodbError(
        new Error('Unexpected failure'),
        'Unable to retrieve user',
      );

      expect(result.message).toBe('Unable to retrieve user');
    });

    it('should handle a string error', () => {
      const result = normalizeDynamodbError('Unexpected failure');

      expect(result.code).toBe('DB_UNKNOWN');
      expect(result.originalError).toBe('Unexpected failure');
    });

    it('should handle null', () => {
      const result = normalizeDynamodbError(null);

      expect(result.code).toBe('DB_UNKNOWN');
      expect(result.originalError).toBeNull();
    });

    it('should handle an object without an error name', () => {
      const originalError = { message: 'Unexpected failure' };

      const result = normalizeDynamodbError(originalError);

      expect(result.code).toBe('DB_UNKNOWN');
      expect(result.originalError).toBe(originalError);
    });
  });

  describe('existing DynamodbError instances', () => {
    it('should return an existing DynamodbError unchanged', () => {
      const originalError = new DynamodbError(
        'Already normalized',
        'DB_CONFLICT',
        409,
      );

      const result = normalizeDynamodbError(originalError);

      expect(result).toBe(originalError);
    });

    it('should preserve specialised DynamodbError instances', () => {
      const originalError = new DynamodbError(
        'Invalid request',
        'DB_VALIDATION',
        400,
      );

      const result = normalizeDynamodbError(originalError);

      expect(result).toBe(originalError);
    });
  });

  describe('operation-specific errors', () => {
    it('should not globally classify ConditionalCheckFailedException', () => {
      const originalError = Object.assign(
        new Error('Conditional check failed'),
        { name: 'ConditionalCheckFailedException' },
      );

      const result = normalizeDynamodbError(originalError);

      expect(result.code).toBe('DB_UNKNOWN');
      expect(result.originalError).toBe(originalError);
    });
  });
});
