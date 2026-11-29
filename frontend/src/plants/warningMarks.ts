import type { Warning } from '../api/types';
import { warningToEffect } from './warningToEffect';

export type PlacementMark = 'skull' | 'bang' | 'none';

/**
 * Mark for a placement, derived from warningToEffect: skull if any skull Effect,
 * else bang if any bang Effect, else none. Wilt, ghost and eyes are drawn elsewhere.
 */
export function placementMark(warnings: ReadonlyArray<Pick<Warning, 'kind'>>): PlacementMark {
  const effects = warnings.map((w) => warningToEffect(w.kind));
  if (effects.includes('skull')) return 'skull';
  if (effects.includes('bang')) return 'bang';
  return 'none';
}
