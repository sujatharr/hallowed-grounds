/**
 * Feature: designer-polish
 * **Validates: Requirement 2.10**
 */
import { describe, expect, it } from 'vitest';
import { POOL_CLEAR_INSIDE_M, POOL_CLEAR_OUTSIDE_M, violatesPoolClearZone } from './poolClearZone.js';
import type { Point } from './types.js';

const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const FENCE = rect(7, 25.3, 17, 29.5);

describe('violatesPoolClearZone', () => {
  it('uses 900 mm outside and 300 mm inside', () => {
    expect(POOL_CLEAR_OUTSIDE_M).toBe(0.9);
    expect(POOL_CLEAR_INSIDE_M).toBe(0.3);
  });

  it('a rectangle 0.89 m outside the fence violates the zone', () => {
    expect(violatesPoolClearZone(rect(17.89, 26, 21, 28), FENCE)).toBe(true);
  });

  it('a rectangle 0.91 m outside the fence does not', () => {
    expect(violatesPoolClearZone(rect(17.91, 26, 21, 28), FENCE)).toBe(false);
  });

  it('a rectangle that touches or crosses the fence violates the zone', () => {
    expect(violatesPoolClearZone(rect(16, 26, 19, 28), FENCE)).toBe(true);
    expect(violatesPoolClearZone(rect(17, 26, 20, 28), FENCE)).toBe(true);
  });

  it('a rectangle inside the fence within 0.3 m of the line violates the zone', () => {
    expect(violatesPoolClearZone(rect(7.2, 26.5, 9, 28), FENCE)).toBe(true);
  });

  it('a rectangle that surrounds the fence violates the zone', () => {
    expect(violatesPoolClearZone(rect(0, 20, 30, 32), FENCE)).toBe(true);
  });

  it('a rectangle far from the fence does not', () => {
    expect(violatesPoolClearZone(rect(0, 0, 4, 4), FENCE)).toBe(false);
  });
});
