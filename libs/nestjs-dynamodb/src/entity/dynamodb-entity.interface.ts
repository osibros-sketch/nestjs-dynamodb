/**
 * Minimum contract for an entity persisted in DynamoDB.
 *
 * Additional persistence conventions, such as versioning and
 * soft deletion, are represented by optional capability interfaces.
 */
export interface DynamodbEntity {
  PK: string;
  SK: string;
  readonly entityType: string;
}
