/**
 * Represents the primary key of an entity in a DynamoDB table
 * using the conventional PK/SK attribute names.
 */
export interface DynamodbKey {
  PK: string;
  SK: string;
}
