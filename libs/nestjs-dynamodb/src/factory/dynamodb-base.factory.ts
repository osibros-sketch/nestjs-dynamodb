import { INITIAL_ENTITY_VERSION } from '../constants/dynamodb.constants.js';
import { TimestampedEntity } from '../entity/timestamped-entity.interface.js';
import { VersionedEntity } from '../entity/versioned-entity.interface.js';

type FactoryManagedFields =
  'PK' | 'SK' | 'entityType' | 'version' | 'createdAt' | 'updatedAt';

type DynamodbFactoryChanges<T> = Partial<Omit<T, FactoryManagedFields>>;

type DynamodbInitialState<T> = Pick<T, Extract<keyof T, 'PK' | 'SK'>> &
  Omit<T, FactoryManagedFields>;

type DynamodbAtomicUpdate<T> = DynamodbFactoryChanges<T> & {
  updatedAt: number;
};

type DynamodbVersionedUpdate<T> = DynamodbFactoryChanges<T> & {
  version: number;
  updatedAt: number;
};

/**
 * Optional helper for entities that use versioning and timestamps.
 */
export abstract class DynamodbBaseFactory<
  T extends VersionedEntity & TimestampedEntity,
> {
  protected abstract readonly entityType: string;

  /**
   * Creates the initial state of an entity.
   */
  protected createInitialState(
    state: DynamodbInitialState<T>,
    timestamp = Date.now(),
  ): T {
    return {
      ...state,
      entityType: this.entityType,
      version: INITIAL_ENTITY_VERSION,
      createdAt: timestamp,
      updatedAt: timestamp,
    } as T;
  }

  /**
   * Creates an update that changes domain fields and updatedAt,
   * without incrementing the entity version.
   */
  protected createAtomicUpdate(
    changes: DynamodbFactoryChanges<T>,
    timestamp = Date.now(),
  ): DynamodbAtomicUpdate<T> {
    return {
      ...changes,
      updatedAt: timestamp,
    };
  }

  /**
   * Creates an update that changes domain fields, increments
   * the entity version and updates updatedAt.
   */
  protected createVersionedUpdate(
    changes: DynamodbFactoryChanges<T>,
    currentVersion: number,
    timestamp = Date.now(),
  ): DynamodbVersionedUpdate<T> {
    return {
      ...changes,
      version: currentVersion + 1,
      updatedAt: timestamp,
    };
  }
}
