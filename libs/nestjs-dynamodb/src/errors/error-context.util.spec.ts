import { describe, expect, it } from 'vitest';

import type { DynamodbContext } from '../types/dynamodb-context.interface.js';
import { formatContextMessage } from './error-context.util.js';

describe('formatContextMessage', () => {
  const singleContext: DynamodbContext = {
    entityType: 'USER',
    pk: 'USER#123',
    sk: 'PROFILE',
  };

  const multipleContexts: DynamodbContext[] = [
    singleContext,
    {
      entityType: 'CIRCLE',
      pk: 'CIRCLE#456',
      sk: 'METADATA',
    },
  ];

  it('should format a single-context message', () => {
    const message = formatContextMessage('Single', 'Multiple', [singleContext]);

    expect(message).toBe('Single: USER [PK: USER#123, SK: PROFILE]');
  });

  it('should format a multiple-context message', () => {
    const message = formatContextMessage(
      'Single',
      'Multiple',
      multipleContexts,
    );

    expect(message).toBe(
      'Multiple: USER [PK: USER#123, SK: PROFILE]; ' +
        'CIRCLE [PK: CIRCLE#456, SK: METADATA]',
    );
  });

  it('should handle an empty context list', () => {
    const message = formatContextMessage('Single', 'Multiple', []);

    expect(message).toBe('Single (no context provided)');
  });
});
