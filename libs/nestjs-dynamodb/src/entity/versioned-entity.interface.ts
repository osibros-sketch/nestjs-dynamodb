import { DynamodbEntity } from './dynamodb-entity.interface.js';

/**
 * Represents an entity that supports version-based concurrency control.
 */
export interface VersionedEntity extends DynamodbEntity {
  version: number;
}
