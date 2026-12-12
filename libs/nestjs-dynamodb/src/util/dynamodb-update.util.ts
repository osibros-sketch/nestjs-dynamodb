export interface UpdateClause {
  UpdateExpression?: string;
  ExpressionAttributeNames?: Record<string, string>;
  ExpressionAttributeValues?: Record<string, unknown>;
}

export interface UpdateClauseOptions {
  /**
   * Atomically increments the version attribute.
   *
   * SET version = if_not_exists(version, :zero) + :one
   */
  incrementVersion?: boolean;
}

/**
 * Builds a DynamoDB UpdateExpression for a shallow changes object.
 *
 * Undefined values generate REMOVE clauses.
 * Nested attribute paths are not supported.
 */
export function buildUpdateClause(
  changes: Record<string, unknown>,
  options?: UpdateClauseOptions,
): UpdateClause {
  const setParts: string[] = [];
  const removeParts: string[] = [];

  const names: Record<string, string> = {};
  const values: Record<string, unknown> = {};

  let index = 0;

  for (const [key, value] of Object.entries(changes)) {
    index++;

    const namePlaceholder = `#n${index}`;
    names[namePlaceholder] = key;

    if (value === undefined) {
      removeParts.push(namePlaceholder);
      continue;
    }

    const valuePlaceholder = `:v${index}`;

    setParts.push(`${namePlaceholder} = ${valuePlaceholder}`);
    values[valuePlaceholder] = value;
  }

  if (options?.incrementVersion) {
    if (Object.hasOwn(changes, 'version')) {
      throw new Error(
        'Version cannot be explicitly updated when incrementVersion is enabled',
      );
    }

    names['#version'] = 'version';
    values[':zero'] = 0;
    values[':one'] = 1;

    setParts.unshift('#version = if_not_exists(#version, :zero) + :one');
  }

  const expressionParts: string[] = [];

  if (setParts.length > 0) {
    expressionParts.push(`SET ${setParts.join(', ')}`);
  }

  if (removeParts.length > 0) {
    expressionParts.push(`REMOVE ${removeParts.join(', ')}`);
  }

  return {
    UpdateExpression:
      expressionParts.length > 0 ? expressionParts.join(' ') : undefined,
    ExpressionAttributeNames: Object.keys(names).length > 0 ? names : undefined,
    ExpressionAttributeValues:
      Object.keys(values).length > 0 ? values : undefined,
  };
}
