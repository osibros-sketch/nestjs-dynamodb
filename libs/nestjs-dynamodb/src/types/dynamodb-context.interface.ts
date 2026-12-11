/**
 * Identifies a DynamoDB entity within its persistence context.
 *
 * Used primarily for operation diagnostics and error reporting.
 */
export interface DynamodbContext {
  entityType: string;
  pk: string;
  sk: string;
}
