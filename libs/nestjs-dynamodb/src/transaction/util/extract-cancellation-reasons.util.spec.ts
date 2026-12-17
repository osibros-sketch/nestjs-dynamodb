import { describe, expect, it } from 'vitest';

import { extractCancellationReasons } from './extract-cancellation-reasons.util.js';

describe('extractCancellationReasons()', () => {
  it('should extract valid cancellation reasons', () => {
    const error = {
      CancellationReasons: [
        { Code: 'None' },
        {
          Code: 'ConditionalCheckFailed',
          Message: 'Condition failed',
        },
        {
          Code: 'TransactionConflict',
          Message: 'Transaction conflict',
        },
      ],
    };

    expect(extractCancellationReasons(error)).toEqual([
      {
        index: 0,
        reason: { Code: 'None' },
      },
      {
        index: 1,
        reason: {
          Code: 'ConditionalCheckFailed',
          Message: 'Condition failed',
        },
      },
      {
        index: 2,
        reason: {
          Code: 'TransactionConflict',
          Message: 'Transaction conflict',
        },
      },
    ]);
  });

  it('should preserve original indexes when filtering invalid entries', () => {
    const error = {
      CancellationReasons: [
        { Code: 'None' },
        null,
        { Code: 'ConditionalCheckFailed' },
        undefined,
        'invalid',
        { Code: 'TransactionConflict' },
      ],
    };

    expect(extractCancellationReasons(error)).toEqual([
      {
        index: 0,
        reason: { Code: 'None' },
      },
      {
        index: 2,
        reason: { Code: 'ConditionalCheckFailed' },
      },
      {
        index: 5,
        reason: { Code: 'TransactionConflict' },
      },
    ]);
  });

  it('should extract a reason containing only a Message', () => {
    const error = {
      CancellationReasons: [{ Message: 'Transaction cancelled' }],
    };

    expect(extractCancellationReasons(error)).toEqual([
      {
        index: 0,
        reason: { Message: 'Transaction cancelled' },
      },
    ]);
  });

  it('should return an empty array when CancellationReasons is missing', () => {
    expect(extractCancellationReasons({})).toEqual([]);
  });

  it('should return an empty array when CancellationReasons is not an array', () => {
    expect(
      extractCancellationReasons({
        CancellationReasons: 'invalid',
      }),
    ).toEqual([]);
  });

  it('should return an empty array when CancellationReasons is empty', () => {
    expect(
      extractCancellationReasons({
        CancellationReasons: [],
      }),
    ).toEqual([]);
  });

  it('should return an empty array when the supplied error is null', () => {
    expect(extractCancellationReasons(null)).toEqual([]);
  });

  it('should return an empty array when the supplied error is undefined', () => {
    expect(extractCancellationReasons(undefined)).toEqual([]);
  });

  it('should return an empty array when the supplied error is a primitive', () => {
    expect(extractCancellationReasons('invalid')).toEqual([]);
    expect(extractCancellationReasons(123)).toEqual([]);
  });

  it('should ignore objects without Code or Message', () => {
    const error = {
      CancellationReasons: [{}, { Code: undefined, Message: undefined }],
    };

    expect(extractCancellationReasons(error)).toEqual([]);
  });

  it('should ignore reasons with invalid Code or Message types', () => {
    const error = {
      CancellationReasons: [
        { Code: 123 },
        { Message: 123 },
        { Code: null },
        { Message: false },
        { Code: 'None', Message: 123 },
      ],
    };

    expect(extractCancellationReasons(error)).toEqual([]);
  });

  it('should accept reasons with both Code and Message omitted individually', () => {
    const error = {
      CancellationReasons: [
        { Code: 'None', Message: undefined },
        { Code: undefined, Message: 'Condition failed' },
      ],
    };

    expect(extractCancellationReasons(error)).toEqual([
      {
        index: 0,
        reason: { Code: 'None', Message: undefined },
      },
      {
        index: 1,
        reason: { Code: undefined, Message: 'Condition failed' },
      },
    ]);
  });
});
