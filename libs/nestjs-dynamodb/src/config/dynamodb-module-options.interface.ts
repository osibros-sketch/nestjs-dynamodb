import type { FactoryProvider, ModuleMetadata } from '@nestjs/common';
import type { DynamodbConfig } from './dynamodb-config.interface.js';

/**
 * Options for asynchronously configuring the DynamoDB module.
 */
export interface DynamodbModuleAsyncOptions extends Pick<
  ModuleMetadata,
  'imports'
> {
  inject?: FactoryProvider['inject'];

  useFactory: (...args: any[]) => Promise<DynamodbConfig> | DynamodbConfig;
}
