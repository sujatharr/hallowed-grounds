/**
 * Feature: designer-polish, Property 8: The 1 m gap
 * **Validates: Requirements 14.4, 14.5**
 *
 * In My yard the Bedroom ends at y = 24.3 and the pool fence starts at y = 25.3, a 1.0 m gap.
 * No candidate may lie in that gap, whatever the request (the pool clear zone alone takes
 * 0.9 m of it).
 */
import { describe, expect, it } from 'vitest';
import { findSpot } from './findSpot.js';
import { myYard } from './fixtures/myYard.js';

const GAP = { x0: 6.9, x1: 17, y0: 24.3, y1: 25.3 };

function inGap(c: { x: number; y: number; width: number; depth: number }): boolean {
  return (
    c.x < GAP.x1 - 1e-9 &&
    c.x + c.width > GAP.x0 + 1e-9 &&
    c.y < GAP.y1 - 1e-9 &&
    c.y + c.depth > GAP.y0 + 1e-9
  );
}

describe('find_spot never uses the 1 m gap between the Bedroom and the pool fence (Property 8)', () => {
  for (const [w, d] of [[3, 3], [1, 1], [4, 2], [0.9, 0.9], [6, 1]] as const) {
    it(`a ${w} x ${d} m request has no candidate in the gap`, () => {
      const r = findSpot(myYard, { width: w, depth: d, limit: 200 }, 2025);
      if (!r.ok) throw new Error(r.message);
      expect(r.candidates.filter(inGap)).toEqual([]);
    });
  }

  it('a request wider than the gap is never returned with a smaller size', () => {
    const r = findSpot(myYard, { width: 3, depth: 3, limit: 200 }, 2025);
    if (!r.ok) throw new Error(r.message);
    expect(r.candidates.length).toBeGreaterThan(0);
    for (const c of r.candidates) {
      expect(c.width).toBeGreaterThanOrEqual(3 - 0.001);
      expect(c.depth).toBeGreaterThanOrEqual(3 - 0.001);
    }
  });
});
