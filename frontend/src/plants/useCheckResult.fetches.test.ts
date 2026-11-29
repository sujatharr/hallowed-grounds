import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { ApiError } from '../api/errors';
import type { CheckResult, Design } from '../api/types';

vi.mock('../api/client', () => ({ getCheckResult: vi.fn() }));

import { getCheckResult } from '../api/client';
import { useCheckResult } from './useCheckResult';

// Validates: Requirements 14.1, 14.2, 14.3, 14.5, 14.7, 14.8, 23.6

const mock = vi.mocked(getCheckResult);

function design(id = 'd1', northAngle = 0): Design {
  return {
    id,
    name: 'D',
    postcode: '2000',
    northAngle,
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
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 0))));

type Props = { d: Design | null; c: number };
const render = (initial: Props) => renderHook(({ d, c }: Props) => useCheckResult(d, c), { initialProps: initial });

describe('useCheckResult fetch counts', () => {
  afterEach(() => vi.resetAllMocks());

  it('sends one request for the first design and one more on a switch, even when the counter follows', async () => {
    mock.mockResolvedValue(check('x'));
    const { rerender } = render({ d: design('a'), c: 0 });
    await settle();
    expect(mock).toHaveBeenCalledTimes(1);

    rerender({ d: design('b'), c: 0 });
    rerender({ d: design('b'), c: 1 }); // the chat reset reports its new counter (new object, same content)
    await settle();
    expect(mock).toHaveBeenCalledTimes(2);
    expect(mock).toHaveBeenLastCalledWith('b');
  });

  it('skips a new design object with the same id and content', async () => {
    mock.mockResolvedValue(check('x'));
    const { rerender } = render({ d: design('a'), c: 0 });
    await settle();
    rerender({ d: design('a'), c: 0 });
    await settle();
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('refetches a new design object with the same id and different content', async () => {
    mock.mockResolvedValue(check('x'));
    const { rerender } = render({ d: design('a', 0), c: 0 });
    await settle();
    rerender({ d: design('a', 90), c: 0 });
    await settle();
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('Retry sends exactly one request', async () => {
    mock.mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce(check('ok'));
    const d = design('a');
    const { result } = render({ d, c: 0 });
    await waitFor(() => expect(result.current.error).not.toBeNull());
    expect(mock).toHaveBeenCalledTimes(1);

    act(() => result.current.retry());
    await waitFor(() => expect(result.current.result).toEqual(check('ok')));
    expect(mock).toHaveBeenCalledTimes(2);
  });

  it('discards a stale success after a design switch', async () => {
    const old = deferred<CheckResult>();
    mock.mockReturnValueOnce(old.promise).mockResolvedValueOnce(check('b'));
    const { result, rerender } = render({ d: design('a'), c: 0 });
    rerender({ d: design('b'), c: 0 });
    await waitFor(() => expect(result.current.result).toEqual(check('b')));

    old.resolve(check('a-late'));
    await settle();
    expect(result.current.result).toEqual(check('b'));
  });

  it('discards a stale failure after a design switch', async () => {
    const old = deferred<CheckResult>();
    mock.mockReturnValueOnce(old.promise).mockResolvedValueOnce(check('b'));
    const { result, rerender } = render({ d: design('a'), c: 0 });
    rerender({ d: design('b'), c: 0 });
    await waitFor(() => expect(result.current.result).toEqual(check('b')));

    old.reject(new ApiError({ kind: 'network', message: 'late' }));
    await settle();
    expect(result.current.error).toBeNull();
    expect(result.current.result).toEqual(check('b'));
  });
});
