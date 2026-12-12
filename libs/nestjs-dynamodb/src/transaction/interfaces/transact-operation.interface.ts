import type { TransactWriteCommandInput } from '@aws-sdk/lib-dynamodb';
import type { DynamodbContext } from '../../types/dynamodb-context.interface.js';

export interface TransactOperation {
  readonly transactItem: NonNullable<
    TransactWriteCommandInput['TransactItems']
  >[number];

  readonly context: DynamodbContext;
}
