export interface DynamodbQueryParams {
  pk: string;
  pkName?: string;
  indexName?: string;
  limit?: number;
  exclusiveStartKey?: Record<string, unknown>;
  reverse?: boolean;
  filterExpression?: string;
  expressionNames?: Record<string, string>;
  expressionValues?: Record<string, unknown>;
  projectionExpression?: string;
}

interface SkQuery {
  sk: string;
  skName?: string;
  skBeginsWith?: never;
}

interface SkBeginsWithQuery {
  sk?: never;
  skName?: string;
  skBeginsWith: string;
}

interface NoSkQuery {
  sk?: undefined;
  skName?: undefined;
  skBeginsWith?: undefined;
}

/**
 * Query parameters supporting an exact sort key, a sort-key prefix,
 * or partition-key-only queries.
 */
export type DynamodbQuery = DynamodbQueryParams &
  (SkQuery | SkBeginsWithQuery | NoSkQuery);
