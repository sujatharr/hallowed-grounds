// Fetches the Check_Result for the current Design, with the Conversation_Counter stale-response guard.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { getCheckResult } from '../api/client';
import { ApiError } from '../api/errors';
import type { CheckResult, Design } from '../api/types';
import { isCurrentTag } from '../chat/conversation';

/**
 * @param design the current Design. A new object (a load, or a chat reply that replaces the Design) triggers a fetch.
 * @param counter the Conversation_Counter (`useChat().state.counter`). It increments on every conversation reset
 *   (design switch or new design). Requests are tagged with it and responses with a stale tag are discarded.
 */
export function useCheckResult(
  design: Design | null,
  counter: number,
): {
  result: CheckResult | null;
  loading: boolean;
  error: ApiError | null;
  retry: () => void;
} {
  const [result, setResult] = useState<CheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const counterRef = useRef(counter);
  // Latest-request guard: a newer request for the same conversation supersedes an older one.
  const seqRef = useRef(0);

  useLayoutEffect(() => {
    counterRef.current = counter;
  });

  const designId = design?.id ?? null;

  useEffect(() => {
    const seq = ++seqRef.current;
    if (designId === null) {
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }
    const tag = counter;
    setLoading(true);
    setError(null);
    getCheckResult(designId).then(
      (r) => {
        if (!isCurrentTag(tag, counterRef.current) || seq !== seqRef.current) return;
        setResult(r);
        setLoading(false);
      },
      (e: unknown) => {
        if (!isCurrentTag(tag, counterRef.current) || seq !== seqRef.current) return;
        setError(
          e instanceof ApiError ? e : new ApiError({ kind: 'network', message: 'The backend could not be reached.' }),
        );
        setLoading(false);
      },
    );
    // `design` (object identity) is a dependency so a replaced Design re-fetches; the counter re-tags after a reset.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design, designId, counter, retryCount]);

  const retry = useCallback(() => setRetryCount((n) => n + 1), []);

  return { result, loading, error, retry };
}
