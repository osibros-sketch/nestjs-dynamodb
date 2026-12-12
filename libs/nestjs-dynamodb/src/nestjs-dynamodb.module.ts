import { DynamicModule, FactoryProvider, Module } from '@nestjs/common';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import {
  DYNAMODB_CLIENT,
  DYNAMODB_CONFIG,
  DYNAMODB_DOCUMENT_CLIENT,
} from './constants/dynamodb.tokens.js';
import { DynamodbClientLifecycle } from './client/dynamodb-client-lifecycle.provider.js';
import type { DynamodbConfig } from './config/dynamodb-config.interface.js';
import type { DynamodbModuleAsyncOptions } from './config/dynamodb-module-options.interface.js';
import { resolveDynamodbConfig } from './config/dynamodb-config.util.js';

@Module({})
export class NestjsDynamodbModule {
  /**
   * Registers the DynamoDB module with synchronous configuration.
   */
  static forRoot(config: DynamodbConfig): DynamicModule {
    return {
      module: NestjsDynamodbModule,
      providers: [
        {
          provide: DYNAMODB_CONFIG,
          useFactory: () => resolveDynamodbConfig(config),
        },
        ...this.createClientProviders(),
        DynamodbClientLifecycle,
      ],
      exports: [DYNAMODB_CONFIG, DYNAMODB_CLIENT, DYNAMODB_DOCUMENT_CLIENT],
    };
  }

  /**
   * Registers the DynamoDB module with asynchronous configuration.
   */
  static forRootAsync(options: DynamodbModuleAsyncOptions): DynamicModule {
    return {
      module: NestjsDynamodbModule,
      imports: options.imports ?? [],
      providers: [
        {
          provide: DYNAMODB_CONFIG,
          useFactory: async (...args: unknown[]) =>
            resolveDynamodbConfig(await options.useFactory(...args)),
          inject: options.inject ?? [],
        },
        ...this.createClientProviders(),
        DynamodbClientLifecycle,
      ],
      exports: [DYNAMODB_CONFIG, DYNAMODB_CLIENT, DYNAMODB_DOCUMENT_CLIENT],
    };
  }

  /**
   * Creates the low-level and document client providers.
   */
  private static createClientProviders(): FactoryProvider[] {
    return [
      {
        provide: DYNAMODB_CLIENT,
        useFactory: (config: ReturnType<typeof resolveDynamodbConfig>) =>
          new DynamoDBClient({
            ...(config.region ? { region: config.region } : {}),
            ...(config.endpoint ? { endpoint: config.endpoint } : {}),
            ...(config.credentials ? { credentials: config.credentials } : {}),
            maxAttempts: config.maxAttempts,
            retryMode: config.retryMode,
          }),
        inject: [DYNAMODB_CONFIG],
      },
      {
        provide: DYNAMODB_DOCUMENT_CLIENT,
        useFactory: (client: DynamoDBClient) =>
          DynamoDBDocumentClient.from(client),
        inject: [DYNAMODB_CLIENT],
      },
    ];
  }
}
