/**
 * Default DynamoDB configuration values.
 */
export const DYNAMODB_DEFAULTS = {
  maxAttempts: 3,
  retryMode: 'standard',
} as const;
