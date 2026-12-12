import { describe, expect, it } from 'vitest';

import { buildUpdateClause } from './dynamodb-update.util.js';

describe('buildUpdateClause', () => {
  it('should build SET expressions', () => {
    const result = buildUpdateClause({
      name: 'John',
      status: 'active',
    });

    expect(result).toEqual({
      UpdateExpression: 'SET #n1 = :v1, #n2 = :v2',
      ExpressionAttributeNames: {
        '#n1': 'name',
        '#n2': 'status',
      },
      ExpressionAttributeValues: {
        ':v1': 'John',
        ':v2': 'active',
      },
    });
  });

  it('should build REMOVE expressions for undefined values', () => {
    const result = buildUpdateClause({
      deletedAt: undefined,
    });

    expect(result).toEqual({
      UpdateExpression: 'REMOVE #n1',
      ExpressionAttributeNames: {
        '#n1': 'deletedAt',
      },
      ExpressionAttributeValues: undefined,
    });
  });

  it('should combine SET and REMOVE expressions', () => {
    const result = buildUpdateClause({
      status: 'active',
      deletedAt: undefined,
    });

    expect(result.UpdateExpression).toBe('SET #n1 = :v1 REMOVE #n2');

    expect(result.ExpressionAttributeNames).toEqual({
      '#n1': 'status',
      '#n2': 'deletedAt',
    });

    expect(result.ExpressionAttributeValues).toEqual({
      ':v1': 'active',
    });
  });

  it('should increment the version when requested', () => {
    const result = buildUpdateClause(
      {
        status: 'active',
      },
      { incrementVersion: true },
    );

    expect(result.UpdateExpression).toBe(
      'SET #version = if_not_exists(#version, :zero) + :one, #n1 = :v1',
    );

    expect(result.ExpressionAttributeNames).toEqual({
      '#n1': 'status',
      '#version': 'version',
    });

    expect(result.ExpressionAttributeValues).toEqual({
      ':v1': 'active',
      ':zero': 0,
      ':one': 1,
    });
  });

  it('should support version increment without other changes', () => {
    const result = buildUpdateClause({}, { incrementVersion: true });

    expect(result.UpdateExpression).toBe(
      'SET #version = if_not_exists(#version, :zero) + :one',
    );
  });

  it('should reject explicit version changes when incrementing automatically', () => {
    expect(() =>
      buildUpdateClause({ version: 5 }, { incrementVersion: true }),
    ).toThrow(
      'Version cannot be explicitly updated when incrementVersion is enabled',
    );
  });

  it('should return an undefined expression for empty changes', () => {
    const result = buildUpdateClause({});

    expect(result).toEqual({
      UpdateExpression: undefined,
      ExpressionAttributeNames: undefined,
      ExpressionAttributeValues: undefined,
    });
  });
});
