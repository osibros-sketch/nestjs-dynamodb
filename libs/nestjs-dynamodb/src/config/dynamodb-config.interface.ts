import type { AwsCredentialIdentity } from '@smithy/types';

/**
 * Configuration options for initializing the DynamoDB client.
 */
export interface DynamodbConfig {
  /** Primary DynamoDB table name */
  tableName: string;

  /** AWS region */
  region?: string;

  /** Custom endpoint, e.g. DynamoDB Local */
  endpoint?: string;

  /** Optional explicit AWS credentials */
  credentials?: AwsCredentialIdentity;

  /** Maximum number of attempts for an operation */
  maxAttempts?: number;

  /** AWS SDK retry strategy */
  retryMode?: 'standard' | 'adaptive';
}
