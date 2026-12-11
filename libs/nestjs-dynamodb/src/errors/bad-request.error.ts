import { DynamodbError } from './dynamodb.error.js';

export class BadRequestError extends DynamodbError {
  constructor(message = 'Bad request', originalError?: unknown) {
    super(message, 'DB_VALIDATION', 400, originalError);

    this.name = new.target.name;
  }
}
