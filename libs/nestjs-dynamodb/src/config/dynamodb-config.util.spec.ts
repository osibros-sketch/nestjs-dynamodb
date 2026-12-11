import { describe, expect, it } from 'vitest';

import { BadRequestError } from '../errors/bad-request.error.js';
import type { DynamodbConfig } from './dynamodb-config.interface.js';
import { resolveDynamodbConfig } from './dynamodb-config.util.js';

describe('resolveDynamodbConfig', () => {
  describe('defaults', () => {
    it('should apply default configuration values', () => {
      const result = resolveDynamodbConfig({
        tableName: 'users',
      });

      expect(result).toEqual({
        tableName: 'users',
        region: 'us-east-1',
        maxAttempts: 3,
        retryMode: 'standard',
      });
    });

    it('should trim the table name', () => {
      const result = resolveDynamodbConfig({
        tableName: '  users  ',
      });

      expect(result.tableName).toBe('users');
    });
  });

  describe('explicit configuration', () => {
    it('should preserve explicitly supplied configuration values', () => {
      const config: DynamodbConfig = {
        tableName: 'users',
        region: 'eu-west-1',
        endpoint: 'http://localhost:8000',
        maxAttempts: 5,
        retryMode: 'adaptive',
      };

      const result = resolveDynamodbConfig(config);

      expect(result).toEqual({
        ...config,
        tableName: 'users',
      });
    });

    it('should preserve explicitly supplied credentials', () => {
      const credentials = {
        accessKeyId: 'test-access-key',
        secretAccessKey: 'test-secret-key',
        sessionToken: 'test-session-token',
      };

      const result = resolveDynamodbConfig({
        tableName: 'users',
        credentials,
      });

      expect(result.credentials).toBe(credentials);
    });

    it('should preserve explicitly supplied endpoint', () => {
      const endpoint = 'https://dynamodb.example.com';

      const result = resolveDynamodbConfig({
        tableName: 'users',
        endpoint,
      });

      expect(result.endpoint).toBe(endpoint);
    });
  });

  describe('table name validation', () => {
    it('should reject a missing configuration object', () => {
      expect(() =>
        resolveDynamodbConfig(undefined as unknown as DynamodbConfig),
      ).toThrow(BadRequestError);
    });

    it('should reject a null configuration object', () => {
      expect(() =>
        resolveDynamodbConfig(null as unknown as DynamodbConfig),
      ).toThrow(BadRequestError);
    });

    it('should reject a missing table name', () => {
      expect(() =>
        resolveDynamodbConfig({
          tableName: undefined as unknown as string,
        }),
      ).toThrow(BadRequestError);
    });

    it('should reject an empty table name', () => {
      expect(() =>
        resolveDynamodbConfig({
          tableName: '',
        }),
      ).toThrow(BadRequestError);
    });

    it('should reject a whitespace-only table name', () => {
      expect(() =>
        resolveDynamodbConfig({
          tableName: '   ',
        }),
      ).toThrow(BadRequestError);
    });
  });

  describe('region validation', () => {
    it('should reject an empty region', () => {
      expect(() =>
        resolveDynamodbConfig({
          tableName: 'users',
          region: '',
        }),
      ).toThrow(BadRequestError);
    });

    it('should reject a whitespace-only region', () => {
      expect(() =>
        resolveDynamodbConfig({
          tableName: 'users',
          region: '   ',
        }),
      ).toThrow(BadRequestError);
    });

    it('should trim a valid region', () => {
      const result = resolveDynamodbConfig({
        tableName: 'users',
        region: '  eu-west-1  ',
      });

      expect(result.region).toBe('eu-west-1');
    });

    it('should use the default region when region is omitted', () => {
      const result = resolveDynamodbConfig({
        tableName: 'users',
      });

      expect(result.region).toBe('us-east-1');
    });

    it('should reject a non-string region', () => {
      expect(() =>
        resolveDynamodbConfig({
          tableName: 'users',
          region: 123 as unknown as string,
        }),
      ).toThrow(BadRequestError);
    });
  });

  describe('endpoint validation', () => {
    it.each([
      'localhost:8000',
      'not-a-url',
      'ftp://localhost:8000',
      'file:///tmp/dynamodb',
    ])('should reject an invalid endpoint: %s', (endpoint) => {
      expect(() =>
        resolveDynamodbConfig({
          tableName: 'users',
          endpoint,
        }),
      ).toThrow(BadRequestError);
    });

    it.each(['http://localhost:8000', 'https://dynamodb.example.com'])(
      'should accept a valid HTTP or HTTPS endpoint: %s',
      (endpoint) => {
        const result = resolveDynamodbConfig({
          tableName: 'users',
          endpoint,
        });

        expect(result.endpoint).toBe(endpoint);
      },
    );

    it('should preserve the original endpoint parsing error', () => {
      try {
        resolveDynamodbConfig({
          tableName: 'users',
          endpoint: 'invalid-url',
        });

        throw new Error('Expected configuration validation to fail');
      } catch (error) {
        expect(error).toBeInstanceOf(BadRequestError);

        const validationError = error as BadRequestError;

        expect(validationError.originalError).toBeInstanceOf(Error);
      }
    });
  });

  describe('maxAttempts validation', () => {
    it.each([0, -1, 1.5, NaN, Infinity])(
      'should reject an invalid maxAttempts value: %s',
      (maxAttempts) => {
        expect(() =>
          resolveDynamodbConfig({
            tableName: 'users',
            maxAttempts,
          }),
        ).toThrow(BadRequestError);
      },
    );

    it.each([1, 2, 3, 5])(
      'should accept a positive integer maxAttempts value: %s',
      (maxAttempts) => {
        const result = resolveDynamodbConfig({
          tableName: 'users',
          maxAttempts,
        });

        expect(result.maxAttempts).toBe(maxAttempts);
      },
    );
  });

  describe('retryMode validation', () => {
    it.each(['standard', 'adaptive'] as const)(
      'should accept retry mode: %s',
      (retryMode) => {
        const result = resolveDynamodbConfig({
          tableName: 'users',
          retryMode,
        });

        expect(result.retryMode).toBe(retryMode);
      },
    );

    it('should reject an unsupported retry mode', () => {
      expect(() =>
        resolveDynamodbConfig({
          tableName: 'users',
          retryMode: 'legacy' as DynamodbConfig['retryMode'],
        }),
      ).toThrow(BadRequestError);
    });
  });
});
