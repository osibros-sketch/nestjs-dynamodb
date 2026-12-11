import { afterEach, describe, expect, it, vi } from 'vitest';

import { INITIAL_ENTITY_VERSION } from '../constants/dynamodb.constants.js';
import type { TimestampedEntity } from '../entity/timestamped-entity.interface.js';
import type { VersionedEntity } from '../entity/versioned-entity.interface.js';
import { DynamodbBaseFactory } from './dynamodb-base.factory.js';

interface TestEntity extends VersionedEntity, TimestampedEntity {
  name: string;
  status: 'active' | 'inactive';
  description?: string;
}

class TestFactory extends DynamodbBaseFactory<TestEntity> {
  protected readonly entityType = 'TEST';

  create(
    state: {
      PK: string;
      SK: string;
      name: string;
      status: TestEntity['status'];
      description?: string;
    },
    timestamp?: number,
  ): TestEntity {
    return this.createInitialState(state, timestamp);
  }

  atomicUpdate(
    changes: Partial<Pick<TestEntity, 'name' | 'status' | 'description'>>,
    timestamp?: number,
  ) {
    return this.createAtomicUpdate(changes, timestamp);
  }

  versionedUpdate(
    changes: Partial<Pick<TestEntity, 'name' | 'status' | 'description'>>,
    currentVersion: number,
    timestamp?: number,
  ) {
    return this.createVersionedUpdate(changes, currentVersion, timestamp);
  }
}

describe('DynamodbBaseFactory', () => {
  const factory = new TestFactory();

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('createInitialState', () => {
    it('should create an entity with the supplied state and initial metadata', () => {
      const timestamp = 1_700_000_000_000;

      const result = factory.create(
        {
          PK: 'USER#123',
          SK: 'PROFILE',
          name: 'John Doe',
          status: 'active',
        },
        timestamp,
      );

      expect(result).toEqual({
        PK: 'USER#123',
        SK: 'PROFILE',
        entityType: 'TEST',
        name: 'John Doe',
        status: 'active',
        version: INITIAL_ENTITY_VERSION,
        createdAt: timestamp,
        updatedAt: timestamp,
      });
    });

    it('should preserve optional domain fields', () => {
      const result = factory.create({
        PK: 'USER#123',
        SK: 'PROFILE',
        name: 'John Doe',
        status: 'active',
        description: 'Test user',
      });

      expect(result.description).toBe('Test user');
    });

    it('should use the current timestamp when one is not supplied', () => {
      const timestamp = 1_700_000_000_000;
      vi.spyOn(Date, 'now').mockReturnValue(timestamp);

      const result = factory.create({
        PK: 'USER#123',
        SK: 'PROFILE',
        name: 'John Doe',
        status: 'active',
      });

      expect(result.createdAt).toBe(timestamp);
      expect(result.updatedAt).toBe(timestamp);
    });

    it('should assign factory metadata even if the input contains conflicting metadata at runtime', () => {
      const timestamp = 1_700_000_000_000;

      const state = {
        PK: 'USER#123',
        SK: 'PROFILE',
        name: 'John Doe',
        status: 'active' as const,
        entityType: 'UNEXPECTED',
        version: 99,
        createdAt: 1,
        updatedAt: 2,
      };

      const result = factory.create(
        state as Parameters<typeof factory.create>[0],
        timestamp,
      );

      expect(result.entityType).toBe('TEST');
      expect(result.version).toBe(INITIAL_ENTITY_VERSION);
      expect(result.createdAt).toBe(timestamp);
      expect(result.updatedAt).toBe(timestamp);
    });
  });

  describe('createAtomicUpdate', () => {
    it('should include the supplied changes and updatedAt without incrementing the version', () => {
      const timestamp = 1_700_000_000_000;

      const result = factory.atomicUpdate(
        {
          name: 'Jane Doe',
          status: 'inactive',
        },
        timestamp,
      );

      expect(result).toEqual({
        name: 'Jane Doe',
        status: 'inactive',
        updatedAt: timestamp,
      });

      expect(result).not.toHaveProperty('version');
      expect(result).not.toHaveProperty('createdAt');
      expect(result).not.toHaveProperty('entityType');
      expect(result).not.toHaveProperty('PK');
      expect(result).not.toHaveProperty('SK');
    });

    it('should use the current timestamp when one is not supplied', () => {
      const timestamp = 1_700_000_000_000;
      vi.spyOn(Date, 'now').mockReturnValue(timestamp);

      const result = factory.atomicUpdate({ name: 'Jane Doe' });

      expect(result.updatedAt).toBe(timestamp);
    });

    it('should support an update with no domain changes', () => {
      const timestamp = 1_700_000_000_000;

      expect(factory.atomicUpdate({}, timestamp)).toEqual({
        updatedAt: timestamp,
      });
    });
  });

  describe('createVersionedUpdate', () => {
    it('should include the supplied changes, increment the version and update updatedAt', () => {
      const timestamp = 1_700_000_000_000;

      const result = factory.versionedUpdate(
        {
          name: 'Jane Doe',
          status: 'inactive',
        },
        5,
        timestamp,
      );

      expect(result).toEqual({
        name: 'Jane Doe',
        status: 'inactive',
        version: 6,
        updatedAt: timestamp,
      });

      expect(result).not.toHaveProperty('createdAt');
      expect(result).not.toHaveProperty('entityType');
      expect(result).not.toHaveProperty('PK');
      expect(result).not.toHaveProperty('SK');
    });

    it('should use the current timestamp when one is not supplied', () => {
      const timestamp = 1_700_000_000_000;
      vi.spyOn(Date, 'now').mockReturnValue(timestamp);

      const result = factory.versionedUpdate({ name: 'Jane Doe' }, 5);

      expect(result.updatedAt).toBe(timestamp);
    });

    it('should support an update with no domain changes', () => {
      const timestamp = 1_700_000_000_000;

      expect(factory.versionedUpdate({}, 5, timestamp)).toEqual({
        version: 6,
        updatedAt: timestamp,
      });
    });
  });
});
