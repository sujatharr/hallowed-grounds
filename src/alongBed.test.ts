import { describe, expect, it } from 'vitest';
import { alongBedRect } from './alongBed.js';
import type { Point } from './types.js';

/**
 * Bug 3 exploration (groundskeeper-behaviour). MUST FAIL on unfixed code: `./alongBed.js` does not exist.
 *
 * **Validates: Requirements 1.5, 2.5**
 */

const homeLot: Point[] = [
  [0, 0],
  [20, 0],
  [20, 32],
  [0, 32],
];

function bounds(p: Point[]) {
  const xs = p.map((q) => q[0]);
  const ys = p.map((q) => q[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
}

describe('alongBedRect', () => {
  it('Home (northAngle 90): a 2 x 3 bed along the west fence is x 8.5..11.5, y 30..32', () => {
    const r = alongBedRect(homeLot, 90, { width: 2, depth: 3, along: 'west' });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const b = bounds(r.polygon);
    expect(b.x0).toBeCloseTo(8.5, 9);
    expect(b.x1).toBeCloseTo(11.5, 9);
    expect(b.y0).toBeCloseTo(30, 9);
    expect(b.y1).toBeCloseTo(32, 9);
    expect(r.edge).toBe('top');
    expect(r.position).toBe('centre');
    expect(r.approximate).toBe(false);
  });

  it('returns ok:false with a message when the bed is longer than the edge', () => {
    const r = alongBedRect(homeLot, 90, { width: 2, depth: 25, along: 'west' });
    expect(r.ok).toBe(false);
  });

  it('marks a northAngle that is not a multiple of 90 as approximate', () => {
    const r = alongBedRect(homeLot, 45, { width: 2, depth: 3, along: 'north' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.approximate).toBe(true);
  });
});
