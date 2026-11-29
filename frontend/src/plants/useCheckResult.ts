// Fetches the Check_Result for the current Design, with the Conversation_Counter stale-response guard.
import { useCallback, useEffect, useRef, useState } from 'react';
import { getCheckResult } from '../api/client';
import { ApiError } from '../api/errors';
import { isFreshResponse } from '../api/requestGuard';
import type { CheckResult, Design } from '../api/types';
import { designContentEqual } from './designContentEqual';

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
  // Request_Sequence for check requests, and the design id behind the latest one.
  const seqRef = useRef(0);
  const latestDesignIdRef = useRef<string | null>(null);
  // The design (and retry count) behind the latest check request.
  const lastRequestRef = useRef<{ design: Design; retryCount: number } | null>(null);

  const designId = design?.id ?? null;

  useEffect(() => {
    // Skip only when the design id and content equal those behind the latest request, and this is not a Retry.
    const last = lastRequestRef.current;
    if (design !== null && last !== null && last.retryCount === retryCount && designContentEqual(last.design, design)) {
      return;
    }
    lastRequestRef.current = design === null ? null : { design, retryCount };
    const seq = ++seqRef.current;
    if (designId === null) {
      setResult(null);
      setError(null);
      setLoading(false);
      return;
    }
    // Design_Id_Guard: the response must match both the design id and the Request_Sequence of the latest
    // check request. A counter change alone (the reset that follows a design switch) must not discard
    // the response, because the skip rule above does not issue a second request for it.
    const tag = { designId, sequence: seq };
    const isFresh = () => isFreshResponse(tag, { designId: latestDesignIdRef.current ?? '', sequence: seqRef.current });
    latestDesignIdRef.current = designId;
    setLoading(true);
    setError(null);
    getCheckResult(designId).then(
      (r) => {
        if (!isFresh()) return;
        setResult(r);
        setLoading(false);
      },
      (e: unknown) => {
        if (!isFresh()) return;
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
