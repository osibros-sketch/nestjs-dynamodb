import { DynamodbEntity } from './dynamodb-entity.interface.js';

/**
 * Represents an entity that supports DynamoDB TTL.
 *
 * The value is a Unix timestamp in seconds.
 */
export interface TtlEntity extends DynamodbEntity {
  ttl?: number;
}
