import type { Warning } from '../api/types';

export type PlacementMark = 'skull' | 'bang' | 'none';

/** Mark for a placement: skull if any pet_toxic warning, bang if other warnings, else none. */
export function placementMark(warnings: ReadonlyArray<Pick<Warning, 'kind'>>): PlacementMark {
  if (warnings.length === 0) return 'none';
  return warnings.some((w) => w.kind === 'pet_toxic') ? 'skull' : 'bang';
}
