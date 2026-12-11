import type { DynamodbContext } from '../types/dynamodb-context.interface.js';
import { DynamodbError } from './dynamodb.error.js';
import { formatContextMessage } from './error-context.util.js';

export class ConflictError extends DynamodbError {
  constructor(
    public readonly contexts: readonly DynamodbContext[],
    originalError?: unknown,
  ) {
    const message = formatContextMessage(
      'Conflict: The specified entity already exists',
      'Conflict: Some of the specified entities already exist',
      contexts,
    );

    super(message, 'DB_CONFLICT', 409, originalError);

    this.name = new.target.name;
  }
}
