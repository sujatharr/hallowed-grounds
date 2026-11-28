import { BRISBANE } from './location.js';
import type { Location } from './location.js';

/**
 * Approximate UTC offset in hours. Brisbane is UTC+10 with no daylight saving.
 * Every other Location uses lon / 15 (ignores daylight saving and political zones).
 */
export function utcOffsetHours(location: Location): number {
  if (location.lat === BRISBANE.lat && location.lon === BRISBANE.lon) return 10;
  return location.lon / 15;
}
