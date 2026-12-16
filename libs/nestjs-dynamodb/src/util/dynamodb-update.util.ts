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

  /**
   * Sets attributes only when they do not already exist.
   *
   * Generates expressions of the form:
   *
   * SET attribute = if_not_exists(attribute, :value)
   */
  setIfNotExists?: Record<string, unknown>;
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

  const changedFields = new Set(Object.keys(changes));
  const conditionalFields = Object.keys(options?.setIfNotExists ?? {});

  // Prevent multiple operations from targeting the same attribute.
  const duplicateFields = conditionalFields.filter((field) =>
    changedFields.has(field),
  );

  if (duplicateFields.length > 0) {
    throw new Error(
      `Attributes cannot appear in both changes and setIfNotExists: ${duplicateFields.join(', ')}`,
    );
  }

  if (options?.incrementVersion && changedFields.has('version')) {
    throw new Error(
      'Version cannot be explicitly updated when incrementVersion is enabled',
    );
  }

  if (options?.incrementVersion && conditionalFields.includes('version')) {
    throw new Error(
      'Version cannot be conditionally initialized when incrementVersion is enabled',
    );
  }

  let index = 0;

  // Ordinary SET and REMOVE operations.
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

  // SET attribute = if_not_exists(attribute, value).
  for (const [key, value] of Object.entries(options?.setIfNotExists ?? {})) {
    if (value === undefined) {
      throw new Error(
        `setIfNotExists does not support undefined values: ${key}`,
      );
    }

    index++;

    const namePlaceholder = `#n${index}`;
    const valuePlaceholder = `:v${index}`;

    names[namePlaceholder] = key;
    values[valuePlaceholder] = value;

    setParts.push(
      `${namePlaceholder} = if_not_exists(${namePlaceholder}, ${valuePlaceholder})`,
    );
  }

  // Atomic version increment.
  if (options?.incrementVersion) {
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
