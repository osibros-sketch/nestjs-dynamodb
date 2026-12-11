import { describe, expect, it } from 'vitest';

import type { DynamodbContext } from '../types/dynamodb-context.interface.js';
import { DynamodbError } from './dynamodb.error.js';
import { NotFoundError } from './not-found.error.js';

describe('NotFoundError', () => {
  const context: DynamodbContext = {
    entityType: 'USER',
    pk: 'USER#123',
    sk: 'PROFILE',
  };

  it('should create an instance of DynamodbError', () => {
    const error = new NotFoundError([context]);

    expect(error).toBeInstanceOf(NotFoundError);
    expect(error).toBeInstanceOf(DynamodbError);
  });

  it('should use the not-found error code and HTTP status', () => {
    const error = new NotFoundError([context]);

    expect(error.code).toBe('DB_NOT_FOUND');
    expect(error.status).toBe(404);
  });

  it('should format a single-context message', () => {
    const error = new NotFoundError([context]);

    expect(error.message).toBe(
      'Not found: The specified entity does not exist: ' +
        'USER [PK: USER#123, SK: PROFILE]',
    );
  });

  it('should format a multiple-context message', () => {
    const secondContext: DynamodbContext = {
      entityType: 'CIRCLE',
      pk: 'CIRCLE#456',
      sk: 'METADATA',
    };

    const error = new NotFoundError([context, secondContext]);

    expect(error.message).toBe(
      'Not found: Some of the specified entities do not exist: ' +
        'USER [PK: USER#123, SK: PROFILE]; ' +
        'CIRCLE [PK: CIRCLE#456, SK: METADATA]',
    );
  });

  it('should handle an empty context list', () => {
    const error = new NotFoundError([]);

    expect(error.message).toBe(
      'Not found: The specified entity does not exist (no context provided)',
    );
  });

  it('should preserve the supplied contexts', () => {
    const contexts = [context];
    const error = new NotFoundError(contexts);

    expect(error.contexts).toBe(contexts);
  });

  it('should preserve the original error', () => {
    const originalError = new Error('Resource not found');
    const error = new NotFoundError([context], originalError);

    expect(error.originalError).toBe(originalError);
    expect(error.cause).toBe(originalError);
  });

  it('should expose the correct error name', () => {
    const error = new NotFoundError([context]);

    expect(error.name).toBe('NotFoundError');
  });
});
