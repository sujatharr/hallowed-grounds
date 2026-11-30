import { structureInClimbableZone } from './geometry.js';
import type { Point } from './types.js';

/** The Pool_Clear_Zone: 900 mm outside a pool fence and 300 mm inside it. */
export const POOL_CLEAR_OUTSIDE_M = 0.9;
export const POOL_CLEAR_INSIDE_M = 0.3;

/**
 * True when `rect` (or any polygon) lies in the clear zone of the fence: it crosses or surrounds
 * the fence line, or is within 0.9 m of it on the outside, or within 0.3 m of it on the inside.
 * It reuses the same geometry check as the climbable-zone site warning, so both agree.
 */
export function violatesPoolClearZone(rect: Point[], fencePolygon: Point[]): boolean {
  return structureInClimbableZone(rect, fencePolygon);
}
