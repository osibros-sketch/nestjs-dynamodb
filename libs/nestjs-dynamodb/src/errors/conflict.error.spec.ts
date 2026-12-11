import { describe, expect, it } from 'vitest';

import type { DynamodbContext } from '../types/dynamodb-context.interface.js';
import { ConflictError } from './conflict.error.js';
import { DynamodbError } from './dynamodb.error.js';

describe('ConflictError', () => {
  const context: DynamodbContext = {
    entityType: 'USER',
    pk: 'USER#123',
    sk: 'PROFILE',
  };

  it('should create an instance of DynamodbError', () => {
    const error = new ConflictError([context]);

    expect(error).toBeInstanceOf(ConflictError);
    expect(error).toBeInstanceOf(DynamodbError);
  });

  it('should use the conflict error code and HTTP status', () => {
    const error = new ConflictError([context]);

    expect(error.code).toBe('DB_CONFLICT');
    expect(error.status).toBe(409);
  });

  it('should format a single-context message', () => {
    const error = new ConflictError([context]);

    expect(error.message).toBe(
      'Conflict: The specified entity already exists: ' +
        'USER [PK: USER#123, SK: PROFILE]',
    );
  });

  it('should format a multiple-context message', () => {
    const secondContext: DynamodbContext = {
      entityType: 'CIRCLE',
      pk: 'CIRCLE#456',
      sk: 'METADATA',
    };

    const error = new ConflictError([context, secondContext]);

    expect(error.message).toBe(
      'Conflict: Some of the specified entities already exist: ' +
        'USER [PK: USER#123, SK: PROFILE]; ' +
        'CIRCLE [PK: CIRCLE#456, SK: METADATA]',
    );
  });

  it('should handle an empty context list', () => {
    const error = new ConflictError([]);

    expect(error.message).toBe(
      'Conflict: The specified entity already exists (no context provided)',
    );
  });

  it('should preserve the supplied contexts', () => {
    const contexts = [context];
    const error = new ConflictError(contexts);

    expect(error.contexts).toBe(contexts);
  });

  it('should preserve the original error', () => {
    const originalError = new Error('Conditional check failed');
    const error = new ConflictError([context], originalError);

    expect(error.originalError).toBe(originalError);
    expect(error.cause).toBe(originalError);
  });

  it('should expose the correct error name', () => {
    const error = new ConflictError([context]);

    expect(error.name).toBe('ConflictError');
  });
});
