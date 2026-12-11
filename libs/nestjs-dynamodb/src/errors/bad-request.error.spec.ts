import { describe, expect, it } from 'vitest';

import { BadRequestError } from './bad-request.error.js';
import { DynamodbError } from './dynamodb.error.js';

describe('BadRequestError', () => {
  it('should create an instance of DynamodbError', () => {
    const error = new BadRequestError();

    expect(error).toBeInstanceOf(BadRequestError);
    expect(error).toBeInstanceOf(DynamodbError);
    expect(error).toBeInstanceOf(Error);
  });

  it('should use the default message', () => {
    const error = new BadRequestError();

    expect(error.message).toBe('Bad request');
  });

  it('should preserve a custom message', () => {
    const error = new BadRequestError('Invalid configuration');

    expect(error.message).toBe('Invalid configuration');
  });

  it('should use the validation error code and HTTP status', () => {
    const error = new BadRequestError();

    expect(error.code).toBe('DB_VALIDATION');
    expect(error.status).toBe(400);
  });

  it('should preserve the original error', () => {
    const originalError = new Error('Invalid endpoint');

    const error = new BadRequestError(
      'Invalid DynamoDB endpoint',
      originalError,
    );

    expect(error.originalError).toBe(originalError);
    expect(error.cause).toBe(originalError);
  });

  it('should preserve a non-Error original value without using it as cause', () => {
    const originalError = { reason: 'invalid configuration' };

    const error = new BadRequestError('Invalid configuration', originalError);

    expect(error.originalError).toBe(originalError);
    expect(error.cause).toBeUndefined();
  });

  it('should expose the correct error name', () => {
    const error = new BadRequestError();

    expect(error.name).toBe('BadRequestError');
  });
});
