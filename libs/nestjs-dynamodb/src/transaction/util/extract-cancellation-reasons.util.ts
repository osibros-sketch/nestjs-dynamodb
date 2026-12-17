import type {
  CancellationReason,
  IndexedCancellationReason,
} from './cancellation-reason.type.js';

/**
 * Type guard for DynamoDB transaction cancellation reasons.
 *
 * Protects against unsafe member access from AWS SDK fields.
 */
function isCancellationReason(value: unknown): value is CancellationReason {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const code = Reflect.get(value, 'Code');
  const message = Reflect.get(value, 'Message');

  return (
    (code === undefined || typeof code === 'string') &&
    (message === undefined || typeof message === 'string') &&
    (code !== undefined || message !== undefined)
  );
}

/**
 * Safely extracts typed cancellation reasons from an unknown error.
 *
 * Each reason retains its original transaction index, allowing
 * callers to associate failures with the corresponding operation.
 *
 * Returns an empty array when cancellation reasons are unavailable
 * or the supplied value does not contain a valid reasons array.
 */
export function extractCancellationReasons(
  error: unknown,
): IndexedCancellationReason[] {
  if (typeof error !== 'object' || error === null) {
    return [];
  }

  const rawReasons: unknown = Reflect.get(error, 'CancellationReasons');

  if (!Array.isArray(rawReasons)) {
    return [];
  }

  return rawReasons.flatMap((value, index) =>
    isCancellationReason(value) ? [{ index, reason: value }] : [],
  );
}
