import { DynamodbEntity } from './dynamodb-entity.interface.js';

/**
 * Represents an entity that supports soft deletion.
 *
 * A defined deletedAt value indicates that the entity is soft-deleted.
 */
export interface SoftDeletableEntity extends DynamodbEntity {
  deletedAt?: number;
}
