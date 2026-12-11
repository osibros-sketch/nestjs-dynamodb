import type { DynamodbContext } from '../types/dynamodb-context.interface.js';
import { DynamodbError } from './dynamodb.error.js';
import { formatContextMessage } from './error-context.util.js';

export class NotFoundError extends DynamodbError {
  constructor(
    public readonly contexts: readonly DynamodbContext[],
    originalError?: unknown,
  ) {
    const message = formatContextMessage(
      'Not found: The specified entity does not exist',
      'Not found: Some of the specified entities do not exist',
      contexts,
    );

    super(message, 'DB_NOT_FOUND', 404, originalError);

    this.name = new.target.name;
  }
}
