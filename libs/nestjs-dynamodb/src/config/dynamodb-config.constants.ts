/**
 * Default DynamoDB configuration values.
 */
export const DYNAMODB_DEFAULTS = {
  region: 'us-east-1',
  maxAttempts: 3,
  retryMode: 'standard',
} as const;
