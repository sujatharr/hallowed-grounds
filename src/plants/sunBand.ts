import type { SunClass } from './types.js';

/** Daily direct-sun hours each sun class needs. */
export const SUN_BANDS: Record<SunClass, { min: number; max: number }> = {
  full: { min: 6, max: 24 },
  part: { min: 3, max: 6 },
  shade: { min: 0, max: 3 },
};

const TOLERANCE_HOURS = 1;

function withinBand(sun: SunClass, hours: number): boolean {
  const { min, max } = SUN_BANDS[sun];
  return hours >= min - TOLERANCE_HOURS && hours <= max + TOLERANCE_HOURS;
}

/**
 * 'good' when both hours are within 1 hour of the plant's band, 'marginal'
 * when only one is, 'none' when neither is.
 */
export function sunFit(
  sun: SunClass,
  summerHours: number,
  winterHours: number,
): 'good' | 'marginal' | 'none' {
  const count = Number(withinBand(sun, summerHours)) + Number(withinBand(sun, winterHours));
  return count === 2 ? 'good' : count === 1 ? 'marginal' : 'none';
}
