import { BadRequestError } from '../errors/bad-request.error.js';
import { DYNAMODB_DEFAULTS } from './dynamodb-config.constants.js';
import { DynamodbConfig } from './dynamodb-config.interface.js';

export type ResolvedDynamodbConfig = Required<
  Pick<DynamodbConfig, 'tableName' | 'maxAttempts' | 'retryMode'>
> &
  Omit<DynamodbConfig, 'tableName' | 'maxAttempts' | 'retryMode'>;

/**
 * Validates and applies defaults to DynamoDB configuration.
 */
export function resolveDynamodbConfig(
  config: DynamodbConfig,
): ResolvedDynamodbConfig {
  if (!config || typeof config !== 'object') {
    throw new BadRequestError('DynamoDB configuration must be provided');
  }

  if (typeof config.tableName !== 'string' || !config.tableName.trim()) {
    throw new BadRequestError('DynamoDB tableName must be provided');
  }

  if (
    config.region !== undefined &&
    (typeof config.region !== 'string' || !config.region.trim())
  ) {
    throw new BadRequestError('DynamoDB region must be a non-empty string');
  }

  if (config.endpoint !== undefined) {
    try {
      const endpoint = new URL(config.endpoint);

      if (!['http:', 'https:'].includes(endpoint.protocol)) {
        throw new Error('Unsupported endpoint protocol');
      }
    } catch (error) {
      throw new BadRequestError(
        'DynamoDB endpoint must be a valid HTTP or HTTPS URL',
        error,
      );
    }
  }

  if (
    config.maxAttempts !== undefined &&
    (!Number.isInteger(config.maxAttempts) || config.maxAttempts < 1)
  ) {
    throw new BadRequestError(
      'DynamoDB maxAttempts must be a positive integer',
    );
  }

  if (
    config.retryMode !== undefined &&
    !['standard', 'adaptive'].includes(config.retryMode)
  ) {
    throw new BadRequestError(
      'DynamoDB retryMode must be either standard or adaptive',
    );
  }

  return {
    ...config,
    tableName: config.tableName.trim(),
    region: config.region?.trim(),
    maxAttempts: config.maxAttempts ?? DYNAMODB_DEFAULTS.maxAttempts,
    retryMode: config.retryMode ?? DYNAMODB_DEFAULTS.retryMode,
  };
}
