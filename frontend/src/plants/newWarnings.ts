import type { Warning } from '../api/types';

type WarningKey = Pick<Warning, 'placementId' | 'kind'>;

// JSON-encoded pair, so ids containing any character cannot collide.
function keyOf(w: WarningKey): string {
  return JSON.stringify([w.placementId, w.kind]);
}

/**
 * Warnings in `next` whose (placementId, kind) pair is not present in `previous`.
 * One entry per distinct pair (the first occurrence in `next`), in `next` order.
 */
export function newWarnings<T extends WarningKey>(
  previous: readonly WarningKey[],
  next: readonly T[],
): T[] {
  const seen = new Set(previous.map(keyOf));
  const result: T[] = [];
  for (const w of next) {
    const k = keyOf(w);
    if (seen.has(k)) continue;
    seen.add(k);
    result.push(w);
  }
  return result;
}
