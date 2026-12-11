import type { DynamodbContext } from '../types/dynamodb-context.interface.js';

export function formatContextMessage(
  prefixSingle: string,
  prefixPlural: string,
  contexts: readonly DynamodbContext[],
): string {
  const isPlural = contexts.length > 1;
  const messageStart = isPlural ? prefixPlural : prefixSingle;

  if (contexts.length === 0) {
    return `${messageStart} (no context provided)`;
  }

  const messageEnd = contexts
    .map(
      (context) =>
        `${context.entityType} [PK: ${context.pk}, SK: ${context.sk}]`,
    )
    .join('; ');

  return `${messageStart}: ${messageEnd}`;
}
