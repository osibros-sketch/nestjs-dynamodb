/**
 * Injection token for the low-level DynamoDB client.
 */
export const DYNAMODB_CLIENT = Symbol('DYNAMODB_CLIENT');

/**
 * Injection token for the resolved DynamoDB configuration.
 */
export const DYNAMODB_CONFIG = Symbol('DYNAMODB_CONFIG');

/**
 * Injection token for the DynamoDB document client.
 */
export const DYNAMODB_DOCUMENT_CLIENT = Symbol('DYNAMODB_DOCUMENT_CLIENT');
