/**
 * Represents a DynamoDB transaction cancellation reason.
 *
 * Both properties are optional because AWS may omit them
 * depending on the failure.
 */
export interface CancellationReason {
  readonly Code?: string;
  readonly Message?: string;
}

/**
 * Associates a cancellation reason with its original transaction index.
 */
export interface IndexedCancellationReason {
  readonly index: number;
  readonly reason: CancellationReason;
}
