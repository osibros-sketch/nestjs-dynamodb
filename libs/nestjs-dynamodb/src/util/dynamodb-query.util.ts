import type { DynamodbQuery } from '../types/dynamodb-query.interface.js';

export interface KeyConditionClause {
  KeyConditionExpression?: string;
  ExpressionAttributeNames?: Record<string, string>;
  ExpressionAttributeValues?: Record<string, unknown>;
}

function createPlaceholder(
  prefix: '#' | ':',
  existing: Record<string, unknown>,
): string {
  let index = 1;
  let placeholder = `${prefix}${prefix === '#' ? 'n' : 'v'}${index}`;

  while (Object.hasOwn(existing, placeholder)) {
    index++;
    placeholder = `${prefix}${prefix === '#' ? 'n' : 'v'}${index}`;
  }

  return placeholder;
}

/**
 * Builds a DynamoDB key condition expression from a repository query.
 *
 * Supports:
 * - Partition key equality (required).
 * - Sort key equality (optional).
 * - Sort key begins_with (optional).
 *
 * Additional expression maps can be supplied when combining the generated
 * key condition with other expressions, such as filter expressions.
 */
export function buildKeyConditionClause(
  query: DynamodbQuery,
  extraNames?: Record<string, string>,
  extraValues?: Record<string, unknown>,
): KeyConditionClause {
  const names = { ...extraNames };
  const values = { ...extraValues };

  const partitionNamePlaceholder = createPlaceholder('#', names);
  const partitionValuePlaceholder = createPlaceholder(':', values);

  names[partitionNamePlaceholder] = query.pkName ?? 'PK';
  values[partitionValuePlaceholder] = query.pk;

  const parts = [`${partitionNamePlaceholder} = ${partitionValuePlaceholder}`];

  if (query.sk !== undefined || query.skBeginsWith !== undefined) {
    const sortNamePlaceholder = createPlaceholder('#', names);
    const sortValuePlaceholder = createPlaceholder(':', values);

    names[sortNamePlaceholder] = query.skName ?? 'SK';

    if (query.skBeginsWith !== undefined) {
      values[sortValuePlaceholder] = query.skBeginsWith;

      parts.push(
        `begins_with(${sortNamePlaceholder}, ${sortValuePlaceholder})`,
      );
    } else {
      values[sortValuePlaceholder] = query.sk;

      parts.push(`${sortNamePlaceholder} = ${sortValuePlaceholder}`);
    }
  }

  return {
    KeyConditionExpression: parts.join(' AND '),
    ExpressionAttributeNames: names,
    ExpressionAttributeValues: values,
  };
}
