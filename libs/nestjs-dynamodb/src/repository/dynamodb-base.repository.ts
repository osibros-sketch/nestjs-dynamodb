import { Inject, Logger } from '@nestjs/common';
import {
  BatchGetCommand,
  DeleteCommand,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
  type DynamoDBDocumentClient,
} from '@aws-sdk/lib-dynamodb';

import {
  DYNAMODB_CONFIG,
  DYNAMODB_DOCUMENT_CLIENT,
} from '../constants/dynamodb.tokens.js';
import type { ResolvedDynamodbConfig } from '../config/dynamodb-config.util.js';
import { BadRequestError } from '../errors/bad-request.error.js';
import { ConflictError } from '../errors/conflict.error.js';
import { normalizeDynamodbError } from '../errors/dynamodb-error-normalizer.js';
import type { DynamodbEntity } from '../entity/dynamodb-entity.interface.js';
import type { TransactOperation } from '../transaction/interfaces/transact-operation.interface.js';
import { DynamodbError } from '../errors/dynamodb.error.js';
import { MAX_BATCH_GET_ITEMS } from '../constants/dynamodb.constants.js';
import { DynamodbKey } from '../types/dynamodb-key.interface.js';
import type { DynamodbQuery } from '../types/dynamodb-query.interface.js';
import type { DynamodbQueryResult } from '../types/dynamodb-query-result.interface.js';
import { buildKeyConditionClause } from '../util/dynamodb-query.util.js';
import type {
  AtomicUpdate,
  LifecycleUpdate,
  VersionedUpdate,
} from '../types/dynamodb-update.type.js';
import type { VersionedEntity } from '../entity/versioned-entity.interface.js';
import type { TimestampedEntity } from '../entity/timestamped-entity.interface.js';
import { DynamodbContext } from '../types/dynamodb-context.interface.js';
import {
  buildUpdateClause,
  type UpdateClauseOptions,
} from '../util/dynamodb-update.util.js';
import type { SoftDeletableEntity } from '../entity/soft-deletable-entity.interface.js';
import { NotFoundError } from '../errors/not-found.error.js';

const MAX_BATCH_GET_RETRIES = 5;
const BATCH_GET_BASE_DELAY_MS = 50;
const MANAGED_UPDATE_FIELDS = new Set([
  'PK',
  'SK',
  'entityType',
  'version',
  'createdAt',
  'deletedAt',
  'ttl',
  'expiryDate',
]);

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export abstract class DynamodbBaseRepository<T extends DynamodbEntity> {
  protected readonly logger = new Logger(this.constructor.name);

  protected abstract readonly entityType: string;

  constructor(
    @Inject(DYNAMODB_DOCUMENT_CLIENT)
    protected readonly client: DynamoDBDocumentClient,

    @Inject(DYNAMODB_CONFIG)
    protected readonly config: ResolvedDynamodbConfig,
  ) {}

  /**
   * Ensures that an entity belongs to this repository.
   */
  protected validateEntityType(item: T): void {
    if (item.entityType !== this.entityType) {
      throw new BadRequestError(
        `Invalid entityType for ${this.entityType} repository`,
      );
    }
  }

  /**
   * Creates an entity only if its primary key does not already exist.
   */
  async putIfNotExists(item: T): Promise<T> {
    this.validateEntityType(item);

    try {
      await this.client.send(
        new PutCommand({
          TableName: this.config.tableName,
          Item: item,
          ConditionExpression:
            'attribute_not_exists(PK) AND attribute_not_exists(SK)',
        }),
      );

      this.logger.verbose(
        `${this.entityType} created [PK=${item.PK}, SK=${item.SK}]`,
      );

      return item;
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        Reflect.get(error, 'name') === 'ConditionalCheckFailedException'
      ) {
        throw new ConflictError(
          [
            {
              entityType: this.entityType,
              pk: item.PK,
              sk: item.SK,
            },
          ],
          error,
        );
      }

      throw normalizeDynamodbError(
        error,
        `Failed to create ${this.entityType} [PK=${item.PK}, SK=${item.SK}]`,
      );
    }
  }

  /**
   * Builds a conditional transaction Put operation.
   *
   * The returned operation is intended for the transaction orchestrator.
   */
  buildCreate(item: T): TransactOperation {
    this.validateEntityType(item);

    return {
      context: {
        entityType: this.entityType,
        pk: item.PK,
        sk: item.SK,
      },
      transactItem: {
        Put: {
          TableName: this.config.tableName,
          Item: item,
          ConditionExpression:
            'attribute_not_exists(PK) AND attribute_not_exists(SK)',
        },
      },
    };
  }

  async findByPkAndSk(
    pk: string,
    sk: string,
    includeDeleted = false,
  ): Promise<T | null> {
    try {
      const result = await this.client.send(
        new GetCommand({
          TableName: this.config.tableName,
          Key: {
            PK: pk,
            SK: sk,
          },
        }),
      );

      const item = result.Item as T | undefined;

      if (!item || !this.isVisibleItem(item, includeDeleted)) {
        return null;
      }

      return item;
    } catch (error: unknown) {
      throw normalizeDynamodbError(
        error,
        `Failed to find ${this.entityType} [PK=${pk}, SK=${sk}]`,
      );
    }
  }

  async batchFindByPkAndSk(
    keys: readonly { pk: string; sk: string }[],
    includeDeleted = false,
  ): Promise<T[]> {
    if (keys.length === 0) {
      return [];
    }

    // Deduplicate keys without relying on a potentially ambiguous delimiter.
    const uniqueKeys = new Map<string, DynamodbKey>();

    for (const key of keys) {
      uniqueKeys.set(JSON.stringify([key.pk, key.sk]), {
        PK: key.pk,
        SK: key.sk,
      });
    }

    const requestedKeys = [...uniqueKeys.values()];
    const items: T[] = [];

    // DynamoDB permits at most 100 keys in a BatchGet request.
    for (
      let offset = 0;
      offset < requestedKeys.length;
      offset += MAX_BATCH_GET_ITEMS
    ) {
      const chunk = requestedKeys.slice(offset, offset + MAX_BATCH_GET_ITEMS);

      let pendingKeys = chunk;

      for (let retry = 0; pendingKeys.length > 0; retry++) {
        let result;

        try {
          result = await this.client.send(
            new BatchGetCommand({
              RequestItems: {
                [this.config.tableName]: {
                  Keys: pendingKeys,
                },
              },
            }),
          );
        } catch (error: unknown) {
          throw normalizeDynamodbError(
            error,
            `Failed to batch-find ${this.entityType} entities`,
          );
        }

        const retrievedItems = (result.Responses?.[this.config.tableName] ??
          []) as T[];

        items.push(...retrievedItems);

        const unprocessedKeys =
          result.UnprocessedKeys?.[this.config.tableName]?.Keys ?? [];

        if (unprocessedKeys.length === 0) {
          break;
        }

        if (retry >= MAX_BATCH_GET_RETRIES) {
          throw new DynamodbError(
            `DynamoDB could not process ${unprocessedKeys.length} batch-get keys after ${MAX_BATCH_GET_RETRIES} retries`,
            'DB_THROUGHPUT_EXCEEDED',
            503,
          );
        }

        pendingKeys = unprocessedKeys as DynamodbKey[];

        await delay(BATCH_GET_BASE_DELAY_MS * 2 ** retry);
      }
    }

    return items.filter((item) => this.isVisibleItem(item, includeDeleted));
  }

  /**
   * Queries entities using a partition key and optional sort-key condition.
   *
   * Returns a single page of results. Callers can use lastEvaluatedKey
   * to retrieve subsequent pages.
   */
  async query(
    params: DynamodbQuery,
    includeDeleted = false,
  ): Promise<DynamodbQueryResult<T>> {
    try {
      const keyCondition = buildKeyConditionClause(
        params,
        params.expressionNames,
        params.expressionValues,
      );

      const result = await this.client.send(
        new QueryCommand({
          TableName: this.config.tableName,
          IndexName: params.indexName,
          KeyConditionExpression: keyCondition.KeyConditionExpression,
          ExpressionAttributeNames: keyCondition.ExpressionAttributeNames,
          ExpressionAttributeValues: keyCondition.ExpressionAttributeValues,
          FilterExpression: params.filterExpression,
          ProjectionExpression: params.projectionExpression,
          Limit: params.limit,
          ExclusiveStartKey: params.exclusiveStartKey,
          ScanIndexForward: !params.reverse,
        }),
      );

      const items = ((result.Items ?? []) as T[]).filter((item) =>
        this.isVisibleItem(item, includeDeleted),
      );

      return {
        items,
        lastEvaluatedKey: result.LastEvaluatedKey,
        count: items.length,
      };
    } catch (error: unknown) {
      throw normalizeDynamodbError(
        error,
        `Failed to query ${this.entityType} entities [PK=${params.pk}]`,
      );
    }
  }

  async updateAtomic(
    pk: string,
    sk: string,
    change: AtomicUpdate<T & VersionedEntity & TimestampedEntity>,
  ): Promise<T> {
    this.validateAtomicUpdate(change);

    const context: DynamodbContext = {
      entityType: this.entityType,
      pk,
      sk,
    };

    try {
      const {
        UpdateExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
      } = buildUpdateClause(change, { incrementVersion: true });

      if (!UpdateExpression) {
        throw new BadRequestError('Invalid update expression');
      }

      const response = await this.client.send(
        new UpdateCommand({
          TableName: this.config.tableName,
          Key: { PK: pk, SK: sk },
          UpdateExpression,
          ExpressionAttributeNames,
          ExpressionAttributeValues,
          ConditionExpression: 'attribute_exists(PK) AND attribute_exists(SK)',
          ReturnValues: 'ALL_NEW',
        }),
      );

      if (!response.Attributes) {
        throw new DynamodbError(
          'No attributes returned after atomic update',
          'DB_UNKNOWN',
        );
      }

      const updated = response.Attributes as T;

      if (updated.entityType !== this.entityType) {
        throw new DynamodbError(
          `Unexpected entityType returned after updating ${this.entityType}`,
          'DB_UNKNOWN',
        );
      }

      this.logger.verbose(
        `${this.entityType} updated atomically [PK=${pk}, SK=${sk}]`,
      );

      return updated;
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        Reflect.get(error, 'name') === 'ConditionalCheckFailedException'
      ) {
        throw new ConflictError([context], error);
      }

      throw normalizeDynamodbError(
        error,
        `Unexpected error atomically updating ${this.entityType} [PK=${pk}, SK=${sk}]`,
      );
    }
  }

  /**
   * Updates an entity only if its current version matches the expected version.
   *
   * The caller supplies the next version and updatedAt timestamp.
   */
  async updateIfMatch(
    pk: string,
    sk: string,
    change: VersionedUpdate<T & VersionedEntity & TimestampedEntity>,
    expectedVersion: number,
  ): Promise<T> {
    this.validateVersionedUpdate(change, expectedVersion);

    const context: DynamodbContext = {
      entityType: this.entityType,
      pk,
      sk,
    };

    try {
      const {
        UpdateExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
      } = buildUpdateClause(change);

      if (!UpdateExpression) {
        throw new BadRequestError('Invalid update expression');
      }

      const response = await this.client.send(
        new UpdateCommand({
          TableName: this.config.tableName,
          Key: { PK: pk, SK: sk },
          UpdateExpression,
          ExpressionAttributeNames,
          ExpressionAttributeValues: {
            ...ExpressionAttributeValues,
            ':expectedVersion': expectedVersion,
          },
          ConditionExpression:
            'attribute_exists(PK) AND attribute_exists(SK) AND version = :expectedVersion',
          ReturnValues: 'ALL_NEW',
        }),
      );

      if (!response.Attributes) {
        throw new DynamodbError(
          'No attributes returned after versioned update',
          'DB_UNKNOWN',
        );
      }

      const updated = response.Attributes as T;

      if (updated.entityType !== this.entityType) {
        throw new DynamodbError(
          `Unexpected entityType returned after updating ${this.entityType}`,
          'DB_UNKNOWN',
        );
      }

      this.logger.verbose(`${this.entityType} updated [PK=${pk}, SK=${sk}]`);

      return updated;
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        Reflect.get(error, 'name') === 'ConditionalCheckFailedException'
      ) {
        throw new ConflictError([context], error);
      }

      throw normalizeDynamodbError(
        error,
        `Unexpected error updating ${this.entityType} [PK=${pk}, SK=${sk}]`,
      );
    }
  }

  /**
   * Updates an entity only when the supplied condition is satisfied.
   *
   * Returns null when the condition is not satisfied.
   * Unlike updateIfMatch(), a failed condition is not treated as a conflict.
   */
  async updateIfCondition(
    pk: string,
    sk: string,
    change: Partial<T>,
    conditionExpression: string,
    conditionExpressionValues?: Record<string, unknown>,
    options?: UpdateClauseOptions,
  ): Promise<T | null> {
    if (Object.keys(change).length === 0) {
      throw new BadRequestError('Update changes cannot be empty');
    }

    if (!conditionExpression.trim()) {
      throw new BadRequestError('Condition expression cannot be empty');
    }

    // Protect managed fields across both update mechanisms.
    const fieldsToValidate = [
      ...Object.keys(change),
      ...Object.keys(options?.setIfNotExists ?? {}),
    ];

    const invalidFields = [...new Set(fieldsToValidate)].filter((field) =>
      MANAGED_UPDATE_FIELDS.has(field),
    );

    if (invalidFields.length > 0) {
      throw new BadRequestError(
        `Update contains managed fields: ${invalidFields.join(', ')}`,
      );
    }

    const context: DynamodbContext = {
      entityType: this.entityType,
      pk,
      sk,
    };

    try {
      const {
        UpdateExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
      } = buildUpdateClause(change, options);

      if (!UpdateExpression) {
        throw new BadRequestError('Invalid update expression');
      }

      // Prevent condition placeholders from overwriting generated update values.
      const generatedPlaceholders = new Set(
        Object.keys(ExpressionAttributeValues ?? {}),
      );

      const conflictingPlaceholders = Object.keys(
        conditionExpressionValues ?? {},
      ).filter((placeholder) => generatedPlaceholders.has(placeholder));

      if (conflictingPlaceholders.length > 0) {
        throw new BadRequestError(
          `Condition expression contains conflicting placeholders: ${conflictingPlaceholders.join(', ')}`,
        );
      }

      const response = await this.client.send(
        new UpdateCommand({
          TableName: this.config.tableName,
          Key: { PK: pk, SK: sk },
          UpdateExpression,
          ExpressionAttributeNames,
          ExpressionAttributeValues: {
            ...ExpressionAttributeValues,
            ...conditionExpressionValues,
          },
          ConditionExpression: conditionExpression,
          ReturnValues: 'ALL_NEW',
        }),
      );

      if (!response.Attributes) {
        throw new DynamodbError(
          'No attributes returned after conditional update',
          'DB_UNKNOWN',
        );
      }

      const updated = response.Attributes as T;

      if (updated.entityType !== this.entityType) {
        throw new DynamodbError(
          `Unexpected entityType returned after conditional update ${this.entityType}`,
          'DB_UNKNOWN',
        );
      }

      this.logger.verbose(
        `${this.entityType} updated conditionally [PK=${pk}, SK=${sk}]`,
      );

      return updated;
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        Reflect.get(error, 'name') === 'ConditionalCheckFailedException'
      ) {
        this.logger.verbose(
          `${this.entityType} conditional update not applied [PK=${pk}, SK=${sk}]`,
        );

        return null;
      }

      this.logger.warn(
        `Failed to conditionally update ${this.entityType} [PK=${pk}, SK=${sk}]`,
        error instanceof Error ? error.stack : undefined,
      );

      throw normalizeDynamodbError(
        error,
        `Unexpected error conditionally updating ${this.entityType} [PK=${pk}, SK=${sk}]`,
      );
    }
  }

  async softDelete(
    pk: string,
    sk: string,
    change: LifecycleUpdate<
      T & VersionedEntity & TimestampedEntity & SoftDeletableEntity
    >,
    expectedVersion: number,
  ): Promise<T> {
    return this.applyLifecycleUpdate(
      pk,
      sk,
      change,
      expectedVersion,
      'soft-delete',
    );
  }

  async restore(
    pk: string,
    sk: string,
    change: LifecycleUpdate<
      T & VersionedEntity & TimestampedEntity & SoftDeletableEntity
    >,
    expectedVersion: number,
  ): Promise<T> {
    return this.applyLifecycleUpdate(
      pk,
      sk,
      change,
      expectedVersion,
      'restore',
    );
  }

  /**
   * Permanently deletes an entity and returns its previous value.
   *
   * Throws NotFoundError if the entity does not exist.
   */
  async hardDelete(pk: string, sk: string): Promise<T> {
    const context: DynamodbContext = {
      entityType: this.entityType,
      pk,
      sk,
    };

    try {
      const response = await this.client.send(
        new DeleteCommand({
          TableName: this.config.tableName,
          Key: { PK: pk, SK: sk },
          ConditionExpression: 'attribute_exists(PK) AND attribute_exists(SK)',
          ReturnValues: 'ALL_OLD',
        }),
      );

      if (!response.Attributes) {
        throw new NotFoundError([context]);
      }

      const deleted = response.Attributes as T;

      if (deleted.entityType !== this.entityType) {
        throw new DynamodbError(
          `Unexpected entityType returned after deleting ${this.entityType}`,
          'DB_UNKNOWN',
        );
      }

      this.logger.verbose(
        `${this.entityType} hard-deleted [PK=${pk}, SK=${sk}]`,
      );

      return deleted;
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        Reflect.get(error, 'name') === 'ConditionalCheckFailedException'
      ) {
        throw new NotFoundError([context], error);
      }

      this.logger.warn(
        `Failed to hard-delete ${this.entityType} [PK=${pk}, SK=${sk}]`,
        error instanceof Error ? error.stack : undefined,
      );

      throw normalizeDynamodbError(
        error,
        `Unexpected error deleting ${this.entityType} [PK=${pk}, SK=${sk}]`,
      );
    }
  }

  /**
   * Builds a transactional delete operation.
   */
  buildDelete(pk: string, sk: string): TransactOperation {
    return {
      context: {
        entityType: this.entityType,
        pk,
        sk,
      },
      transactItem: {
        Delete: {
          TableName: this.config.tableName,
          Key: { PK: pk, SK: sk },
          ConditionExpression: 'attribute_exists(PK) AND attribute_exists(SK)',
        },
      },
    };
  }

  private isVisibleItem(item: T, includeDeleted: boolean): boolean {
    if (item.entityType !== this.entityType) {
      return false;
    }

    if (includeDeleted) {
      return true;
    }

    const deletedAt = (item as T & { deletedAt?: number }).deletedAt;

    return deletedAt === undefined;
  }

  private validateAtomicUpdate(changes: Record<string, unknown>): void {
    const invalidFields = Object.keys(changes).filter((field) =>
      MANAGED_UPDATE_FIELDS.has(field),
    );

    if (invalidFields.length > 0) {
      throw new BadRequestError(
        `Update contains managed fields: ${invalidFields.join(', ')}`,
      );
    }

    if (
      !Object.hasOwn(changes, 'updatedAt') ||
      typeof changes.updatedAt !== 'number' ||
      !Number.isFinite(changes.updatedAt)
    ) {
      throw new BadRequestError(
        'Atomic updates require a valid updatedAt timestamp',
      );
    }

    const businessFields = Object.keys(changes).filter(
      (field) => field !== 'updatedAt',
    );

    if (businessFields.length === 0) {
      throw new BadRequestError('Update changes cannot be empty');
    }
  }

  private validateVersionedUpdate(
    changes: Record<string, unknown>,
    expectedVersion: number,
  ): void {
    const invalidFields = Object.keys(changes).filter(
      (field) => MANAGED_UPDATE_FIELDS.has(field) && field !== 'version',
    );

    if (invalidFields.length > 0) {
      throw new BadRequestError(
        `Update contains managed fields: ${invalidFields.join(', ')}`,
      );
    }

    if (
      !Number.isSafeInteger(expectedVersion) ||
      expectedVersion < 1 ||
      !Number.isSafeInteger(expectedVersion + 1)
    ) {
      throw new BadRequestError(
        'Expected version must be a positive safe integer with a safe successor',
      );
    }

    if (
      !Object.hasOwn(changes, 'version') ||
      !Number.isSafeInteger(changes.version) ||
      changes.version !== expectedVersion + 1
    ) {
      throw new BadRequestError(
        'Update version must be exactly one greater than the expected version',
      );
    }

    if (
      !Object.hasOwn(changes, 'updatedAt') ||
      typeof changes.updatedAt !== 'number' ||
      !Number.isFinite(changes.updatedAt)
    ) {
      throw new BadRequestError(
        'Versioned updates require a valid updatedAt timestamp',
      );
    }

    const businessFields = Object.keys(changes).filter(
      (field) => field !== 'version' && field !== 'updatedAt',
    );

    if (businessFields.length === 0) {
      throw new BadRequestError('Update changes cannot be empty');
    }
  }

  private validateLifecycleUpdate(
    changes: Record<string, unknown>,
    expectedVersion: number,
    action: 'soft-delete' | 'restore',
  ): void {
    const allowedFields = new Set([
      'version',
      'updatedAt',
      'deletedAt',
      'ttl',
      'expiryDate',
    ]);

    const invalidFields = Object.keys(changes).filter(
      (field) => !allowedFields.has(field),
    );

    if (invalidFields.length > 0) {
      throw new BadRequestError(
        `Lifecycle update contains invalid fields: ${invalidFields.join(', ')}`,
      );
    }

    if (
      !Number.isSafeInteger(expectedVersion) ||
      expectedVersion < 1 ||
      !Number.isSafeInteger(expectedVersion + 1)
    ) {
      throw new BadRequestError(
        'Expected version must be a positive safe integer with a safe successor',
      );
    }

    if (
      !Object.hasOwn(changes, 'version') ||
      !Number.isSafeInteger(changes.version) ||
      changes.version !== expectedVersion + 1
    ) {
      throw new BadRequestError(
        'Update version must be exactly one greater than the expected version',
      );
    }

    if (
      !Object.hasOwn(changes, 'updatedAt') ||
      typeof changes.updatedAt !== 'number' ||
      !Number.isFinite(changes.updatedAt)
    ) {
      throw new BadRequestError(
        'Lifecycle updates require a valid updatedAt timestamp',
      );
    }

    if (action === 'soft-delete') {
      if (
        !Object.hasOwn(changes, 'deletedAt') ||
        typeof changes.deletedAt !== 'number' ||
        !Number.isFinite(changes.deletedAt)
      ) {
        throw new BadRequestError(
          'Soft deletion requires a valid deletedAt timestamp',
        );
      }
    } else if (
      !Object.hasOwn(changes, 'deletedAt') ||
      changes.deletedAt !== undefined
    ) {
      throw new BadRequestError(
        'Restoration requires deletedAt to be undefined',
      );
    }

    const hasTtl = Object.hasOwn(changes, 'ttl');
    const hasExpiryDate = Object.hasOwn(changes, 'expiryDate');

    if (hasTtl !== hasExpiryDate) {
      throw new BadRequestError(
        'Lifecycle updates must set or remove ttl and expiryDate together',
      );
    }

    if (hasTtl) {
      const ttl = changes.ttl;
      const expiryDate = changes.expiryDate;

      const removingMetadata = ttl === undefined && expiryDate === undefined;
      const settingMetadata =
        typeof ttl === 'number' &&
        Number.isFinite(ttl) &&
        typeof expiryDate === 'number' &&
        Number.isFinite(expiryDate);

      if (!removingMetadata && !settingMetadata) {
        throw new BadRequestError(
          'ttl and expiryDate must both be valid numbers or both be undefined',
        );
      }
    }
  }

  private async applyLifecycleUpdate(
    pk: string,
    sk: string,
    change: LifecycleUpdate<
      T & VersionedEntity & TimestampedEntity & SoftDeletableEntity
    >,
    expectedVersion: number,
    action: 'soft-delete' | 'restore',
  ): Promise<T> {
    this.validateLifecycleUpdate(change, expectedVersion, action);

    const context: DynamodbContext = {
      entityType: this.entityType,
      pk,
      sk,
    };

    try {
      const {
        UpdateExpression,
        ExpressionAttributeNames,
        ExpressionAttributeValues,
      } = buildUpdateClause(change);

      if (!UpdateExpression) {
        throw new BadRequestError('Invalid lifecycle update expression');
      }

      const response = await this.client.send(
        new UpdateCommand({
          TableName: this.config.tableName,
          Key: { PK: pk, SK: sk },
          UpdateExpression,
          ExpressionAttributeNames,
          ExpressionAttributeValues: {
            ...ExpressionAttributeValues,
            ':expectedVersion': expectedVersion,
          },
          ConditionExpression:
            action === 'soft-delete'
              ? 'attribute_exists(PK) AND attribute_exists(SK) AND version = :expectedVersion AND attribute_not_exists(deletedAt)'
              : 'attribute_exists(PK) AND attribute_exists(SK) AND version = :expectedVersion AND attribute_exists(deletedAt)',
          ReturnValues: 'ALL_NEW',
        }),
      );

      if (!response.Attributes) {
        throw new DynamodbError(
          `No attributes returned after ${action} ${this.entityType}`,
          'DB_UNKNOWN',
        );
      }

      const updated = response.Attributes as T;

      if (updated.entityType !== this.entityType) {
        throw new DynamodbError(
          `Unexpected entityType returned after ${action} ${this.entityType}`,
          'DB_UNKNOWN',
        );
      }

      this.logger.verbose(
        `${this.entityType} ${action === 'soft-delete' ? 'soft-deleted' : 'restored'} [PK=${pk}, SK=${sk}]`,
      );

      return updated;
    } catch (error: unknown) {
      if (
        typeof error === 'object' &&
        error !== null &&
        Reflect.get(error, 'name') === 'ConditionalCheckFailedException'
      ) {
        throw new ConflictError([context], error);
      }

      this.logger.warn(
        `Failed to ${action} ${this.entityType} [PK=${pk}, SK=${sk}]`,
        error instanceof Error ? error.stack : undefined,
      );

      throw normalizeDynamodbError(
        error,
        `Unexpected error attempting to ${action} ${this.entityType} [PK=${pk}, SK=${sk}]`,
      );
    }
  }
}
