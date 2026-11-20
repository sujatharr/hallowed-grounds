import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { containedIn, sharesInterior } from './geometry.js';
import type { Point } from './types.js';

const RUNS = { numRuns: 100 };

const coord = fc.integer({ min: 0, max: 20 });

const rectArb: fc.Arbitrary<Point[]> = fc
  .record({ x: coord, y: coord, w: fc.integer({ min: 1, max: 20 }), h: fc.integer({ min: 1, max: 20 }) })
  .map(({ x, y, w, h }): Point[] => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ]);

// Arbitrary open rings (may be degenerate or self-intersecting); verdicts must still agree.
// The "open" form must not already repeat its first point.
const looseArb: fc.Arbitrary<Point[]> = fc
  .array(fc.tuple(coord, coord), { minLength: 3, maxLength: 8 })
  .filter((r) => {
    const f = r[0];
    const l = r[r.length - 1];
    return f[0] !== l[0] || f[1] !== l[1];
  });

const ringArb = fc.oneof(rectArb, rectArb, looseArb);

const closed = (r: Point[]): Point[] => [...r, [r[0][0], r[0][1]]];

describe('geometry ring representation', () => {
  it('Feature: hallowed-grounds-mcp-server, Property 11: closed-ring representation does not change geometry verdicts (Validates: 5.7)', () => {
    fc.assert(
      fc.property(ringArb, ringArb, (a, b) => {
        const contained = containedIn(a, b);
        const shares = sharesInterior(a, b);
        for (const [ra, rb] of [
          [closed(a), b],
          [a, closed(b)],
          [closed(a), closed(b)],
        ] as [Point[], Point[]][]) {
          expect(containedIn(ra, rb)).toBe(contained);
          expect(sharesInterior(ra, rb)).toBe(shares);
        }
      }),
      RUNS,
    );
  });
});
