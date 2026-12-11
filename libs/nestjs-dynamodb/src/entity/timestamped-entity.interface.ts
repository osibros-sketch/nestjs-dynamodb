import { DynamodbEntity } from './dynamodb-entity.interface.js';

/**
 * Represents an entity that maintains creation and modification timestamps.
 */
export interface TimestampedEntity extends DynamodbEntity {
  createdAt: number;
  updatedAt: number;
}
