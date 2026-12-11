/**
 * Initial version assigned to newly created versioned entities.
 */
export const INITIAL_ENTITY_VERSION = 1 as const;

/**
 * Maximum number of items accepted by a single BatchGetItem request.
 */
export const MAX_BATCH_GET_ITEMS = 100 as const;

/**
 * Maximum number of put/delete operations accepted by a single
 * BatchWriteItem request.
 */
export const MAX_BATCH_WRITE_ITEMS = 25 as const;

/**
 * Maximum number of operations accepted by a single
 * TransactWriteItems request.
 */
export const MAX_TRANSACTION_ITEMS = 100 as const;
