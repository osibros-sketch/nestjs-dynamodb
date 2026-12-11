import type { ErrorCode } from './error-code.type.js';

/**
 * Base error for normalized DynamoDB failures.
 *
 * The original low-level error is retained for diagnostics.
 *
 * IMPORTANT:
 * originalError may contain sensitive data, large payloads,
 * or non-serializable values. It must not be exposed directly
 * through API responses or unrestricted logs.
 */
export class DynamodbError extends Error {
  public readonly code: ErrorCode;
  public readonly status?: number;
  public readonly originalError?: unknown;

  constructor(
    message: string,
    code: ErrorCode = 'DB_UNKNOWN',
    status?: number,
    originalError?: unknown,
  ) {
    super(message, {
      cause: originalError instanceof Error ? originalError : undefined,
    });

    this.name = new.target.name;
    this.code = code;
    this.status = status;
    this.originalError = originalError;

    Object.setPrototypeOf(this, new.target.prototype);

    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, this.constructor);
    }
  }
}
