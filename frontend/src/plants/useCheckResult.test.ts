import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { CheckResult, Design } from '../api/types';

vi.mock('../api/client', () => ({ getCheckResult: vi.fn() }));

import { getCheckResult } from '../api/client';
import { useCheckResult } from './useCheckResult';

// Validates: Requirements 15.3, 15.4, 15.10

const mock = vi.mocked(getCheckResult);

function design(id = 'd1'): Design {
  return {
    id,
    name: 'D',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [],
    structures: [],
    beds: [],
    plantPlacements: [],
  };
}

function check(tag: string): CheckResult {
  return { beds: [], warnings: [], unknownPlantIds: [], plants: {}, location: { tag } } as unknown as CheckResult;
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe('useCheckResult', () => {
  afterEach(() => vi.clearAllMocks());

  it('fetches after a Design loads and again when a chat reply replaces it', async () => {
    mock.mockResolvedValueOnce(check('first')).mockResolvedValueOnce(check('second'));
    const { result, rerender } = renderHook(({ d, c }) => useCheckResult(d, c), {
      initialProps: { d: null as Design | null, c: 0 },
    });
    expect(mock).not.toHaveBeenCalled();

    rerender({ d: design(), c: 0 });
    await waitFor(() => expect(result.current.result).toEqual(check('first')));
    expect(mock).toHaveBeenCalledWith('d1');

    rerender({ d: { ...design(), northAngle: 90 }, c: 0 }); // new object, same id, different content: a chat reply
    await waitFor(() => expect(result.current.result).toEqual(check('second')));
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('discards a response tagged with a stale conversation counter', async () => {
    const old = deferred<CheckResult>();
    mock.mockReturnValueOnce(old.promise).mockResolvedValueOnce(check('fresh'));
    const { result, rerender } = renderHook(({ d, c }) => useCheckResult(d, c), {
      initialProps: { d: design('a') as Design | null, c: 0 },
    });
    rerender({ d: design('b'), c: 1 });
    await waitFor(() => expect(result.current.result).toEqual(check('fresh')));

    await act(async () => {
      old.resolve(check('stale'));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(result.current.result).toEqual(check('fresh'));
  });

  it('keeps the response when only the counter changes after a design switch (no empty panel)', async () => {
    const pending = deferred<CheckResult>();
    mock.mockReturnValueOnce(pending.promise);
    const d = design('b');
    const { result, rerender } = renderHook(({ c }) => useCheckResult(d, c), { initialProps: { c: 0 } });
    rerender({ c: 1 }); // the chat reset reports its new counter after the design was already fetched
    await act(async () => {
      pending.resolve(check('kept'));
      await new Promise((r) => setTimeout(r, 0));
    });
    expect(mock).toHaveBeenCalledTimes(1);
    expect(result.current.result).toEqual(check('kept'));
  });

  it('exposes an error and retries', async () => {
    mock.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(check('ok'));
    const d = design();
    const { result } = renderHook(() => useCheckResult(d, 0));
    await waitFor(() => expect(result.current.error).not.toBeNull());
    act(() => result.current.retry());
    await waitFor(() => expect(result.current.result).toEqual(check('ok')));
    expect(result.current.error).toBeNull();
  });
});
