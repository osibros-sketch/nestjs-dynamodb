/**
 * Normalized DynamoDB error codes.
 *
 * These abstract away underlying DynamoDB / AWS SDK errors
 * so higher layers can react consistently.
 */
export type ErrorCode =
  | 'DB_CANCELLED'
  | 'DB_CONFLICT'
  | 'DB_NOT_FOUND'
  | 'DB_TIMEOUT'
  | 'DB_UNKNOWN'
  | 'DB_VALIDATION'
  | 'DB_THROUGHPUT_EXCEEDED';
