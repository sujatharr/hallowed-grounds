import { SUN_BANDS } from './sunBand.js';
import type { SunClass } from './types.js';

/** Hours of tolerance either side of a plant's sun band before it is a problem. */
export const HOURS_TOLERANCE = 1;

export type SunVerdict =
  | { kind: 'scorch'; hours: number; limit: number }
  | { kind: 'sulk'; hours: number; need: number };

/**
 * The one scorch and sulk rule, used by check_design and by apply_layout.
 * Scorch: summer hours above the band maximum plus the tolerance.
 * Sulk: the lower of summer and winter hours below the band minimum less the tolerance.
 * Scorch comes first when both apply.
 */
export function sunVerdicts(sun: SunClass, summerHours: number, winterHours: number): SunVerdict[] {
  const band = SUN_BANDS[sun];
  const out: SunVerdict[] = [];
  if (summerHours > band.max + HOURS_TOLERANCE) {
    out.push({ kind: 'scorch', hours: summerHours, limit: band.max });
  }
  const lowest = Math.min(summerHours, winterHours);
  if (lowest < band.min - HOURS_TOLERANCE) {
    out.push({ kind: 'sulk', hours: lowest, need: band.min });
  }
  return out;
}
