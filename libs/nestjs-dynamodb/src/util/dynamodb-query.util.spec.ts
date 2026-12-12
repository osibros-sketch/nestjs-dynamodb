import { describe, expect, it } from 'vitest';

import { buildKeyConditionClause } from './dynamodb-query.util.js';

describe('buildKeyConditionClause', () => {
  it('should build a partition key equality condition', () => {
    const result = buildKeyConditionClause({
      pk: 'USER#123',
    });

    expect(result).toEqual({
      KeyConditionExpression: '#n1 = :v1',
      ExpressionAttributeNames: {
        '#n1': 'PK',
      },
      ExpressionAttributeValues: {
        ':v1': 'USER#123',
      },
    });
  });

  it('should build a partition and sort key equality condition', () => {
    const result = buildKeyConditionClause({
      pk: 'USER#123',
      sk: 'PROFILE#123',
    });

    expect(result).toEqual({
      KeyConditionExpression: '#n1 = :v1 AND #n2 = :v2',
      ExpressionAttributeNames: {
        '#n1': 'PK',
        '#n2': 'SK',
      },
      ExpressionAttributeValues: {
        ':v1': 'USER#123',
        ':v2': 'PROFILE#123',
      },
    });
  });

  it('should build a begins_with sort key condition', () => {
    const result = buildKeyConditionClause({
      pk: 'USER#123',
      skBeginsWith: 'PROFILE#',
    });

    expect(result).toEqual({
      KeyConditionExpression: '#n1 = :v1 AND begins_with(#n2, :v2)',
      ExpressionAttributeNames: {
        '#n1': 'PK',
        '#n2': 'SK',
      },
      ExpressionAttributeValues: {
        ':v1': 'USER#123',
        ':v2': 'PROFILE#',
      },
    });
  });

  it('should support custom partition and sort key names', () => {
    const result = buildKeyConditionClause({
      pk: 'USER#123',
      pkName: 'GSI1PK',
      sk: 'PROFILE#123',
      skName: 'GSI1SK',
    });

    expect(result.ExpressionAttributeNames).toEqual({
      '#n1': 'GSI1PK',
      '#n2': 'GSI1SK',
    });
  });

  it('should preserve additional expression maps', () => {
    const result = buildKeyConditionClause(
      { pk: 'USER#123' },
      { '#filter': 'status' },
      { ':status': 'active' },
    );

    expect(result.ExpressionAttributeNames).toEqual({
      '#filter': 'status',
      '#n1': 'PK',
    });

    expect(result.ExpressionAttributeValues).toEqual({
      ':status': 'active',
      ':v1': 'USER#123',
    });
  });

  it('should avoid placeholder collisions', () => {
    const result = buildKeyConditionClause(
      { pk: 'USER#123' },
      {
        '#n1': 'status',
        '#n3': 'category',
      },
      {
        ':v1': 'active',
        ':v3': 'category',
      },
    );

    expect(result.KeyConditionExpression).toBe('#n2 = :v2');

    expect(result.ExpressionAttributeNames).toEqual({
      '#n1': 'status',
      '#n3': 'category',
      '#n2': 'PK',
    });

    expect(result.ExpressionAttributeValues).toEqual({
      ':v1': 'active',
      ':v3': 'category',
      ':v2': 'USER#123',
    });
  });
});
