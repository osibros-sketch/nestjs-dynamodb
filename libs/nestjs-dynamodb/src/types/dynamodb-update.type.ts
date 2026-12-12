import type { DynamodbEntity } from '../entity/dynamodb-entity.interface.js';
import type { HardDeletableEntity } from '../entity/hard-deletable-entity.interface.js';
import type { SoftDeletableEntity } from '../entity/soft-deletable-entity.interface.js';
import type { TimestampedEntity } from '../entity/timestamped-entity.interface.js';
import type { VersionedEntity } from '../entity/versioned-entity.interface.js';

/**
 * Fields managed by the persistence library or repository lifecycle.
 *
 * These fields cannot be modified through ordinary business updates.
 */
type ManagedFields =
  | 'PK'
  | 'SK'
  | 'entityType'
  | 'version'
  | 'createdAt'
  | 'updatedAt'
  | 'deletedAt'
  | 'ttl'
  | 'expiryDate';

/**
 * Fields that external callers may modify during a business update.
 */
export type Updatable<T extends DynamodbEntity> = Partial<
  Omit<T, ManagedFields>
>;

/**
 * Updates that do not require optimistic concurrency control.
 *
 * The repository increments the entity version atomically.
 */
export type AtomicUpdate<T extends VersionedEntity & TimestampedEntity> =
  Updatable<T> & Pick<T, 'updatedAt'>;

/**
 * Updates that require optimistic concurrency control.
 *
 * The repository checks the expected version before applying changes.
 */
export type VersionedUpdate<T extends VersionedEntity & TimestampedEntity> =
  Updatable<T> & Pick<T, 'version' | 'updatedAt'>;

/**
 * Deletion metadata must be set or removed together for hard-deletable
 * entities.
 */
export type DeletionMetadataUpdate<T> = T extends HardDeletableEntity
  ? | { ttl: number; expiryDate: number }
    | { ttl: undefined; expiryDate: undefined }
  : {};

/**
 * Updates associated with soft deletion and restoration.
 */
export type LifecycleUpdate<
  T extends VersionedEntity & TimestampedEntity & SoftDeletableEntity,
> = Pick<T, 'version' | 'updatedAt'> & {
  deletedAt?: number;
} & DeletionMetadataUpdate<T>;

/**
 * Updates that require optimistic concurrency control.
 */
export type VersionControlledUpdate<
  T extends VersionedEntity & TimestampedEntity & SoftDeletableEntity,
> = VersionedUpdate<T> | LifecycleUpdate<T>;
