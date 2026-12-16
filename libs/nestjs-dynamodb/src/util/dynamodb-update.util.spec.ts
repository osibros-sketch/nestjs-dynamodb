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

  describe('setIfNotExists', () => {
    it('should build conditional SET expressions', () => {
      const result = buildUpdateClause(
        {
          status: 'active',
        },
        {
          setIfNotExists: {
            createdAt: 1000,
            role: 'member',
          },
        },
      );

      expect(result.UpdateExpression).toBe(
        'SET #n1 = :v1, #n2 = if_not_exists(#n2, :v2), #n3 = if_not_exists(#n3, :v3)',
      );

      expect(result.ExpressionAttributeNames).toEqual({
        '#n1': 'status',
        '#n2': 'createdAt',
        '#n3': 'role',
      });

      expect(result.ExpressionAttributeValues).toEqual({
        ':v1': 'active',
        ':v2': 1000,
        ':v3': 'member',
      });
    });

    it('should support setIfNotExists without ordinary changes', () => {
      const result = buildUpdateClause(
        {},
        {
          setIfNotExists: {
            createdAt: 1000,
          },
        },
      );

      expect(result.UpdateExpression).toBe('SET #n1 = if_not_exists(#n1, :v1)');
    });

    it('should combine setIfNotExists with version increment', () => {
      const result = buildUpdateClause(
        {
          status: 'active',
        },
        {
          incrementVersion: true,
          setIfNotExists: {
            createdAt: 1000,
          },
        },
      );

      expect(result.UpdateExpression).toBe(
        'SET #version = if_not_exists(#version, :zero) + :one, #n1 = :v1, #n2 = if_not_exists(#n2, :v2)',
      );

      expect(result.ExpressionAttributeValues).toEqual({
        ':v1': 'active',
        ':v2': 1000,
        ':zero': 0,
        ':one': 1,
      });
    });

    it('should reject attributes appearing in both changes and setIfNotExists', () => {
      expect(() =>
        buildUpdateClause(
          {
            status: 'active',
          },
          {
            setIfNotExists: {
              status: 'pending',
            },
          },
        ),
      ).toThrow(
        'Attributes cannot appear in both changes and setIfNotExists: status',
      );
    });

    it('should reject undefined conditional values', () => {
      expect(() =>
        buildUpdateClause(
          {},
          {
            setIfNotExists: {
              createdAt: undefined,
            },
          },
        ),
      ).toThrow('setIfNotExists does not support undefined values: createdAt');
    });

    it('should reject version initialization when incrementVersion is enabled', () => {
      expect(() =>
        buildUpdateClause(
          {},
          {
            incrementVersion: true,
            setIfNotExists: {
              version: 1,
            },
          },
        ),
      ).toThrow(
        'Version cannot be conditionally initialized when incrementVersion is enabled',
      );
    });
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
