import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { alongBedRect, type AlongSide } from './alongBed.js';
import { compassToPage } from './sun/pageDirection.js';
import type { Point } from './types.js';

/**
 * Bug 3 exploration (groundskeeper-behaviour). MUST FAIL on unfixed code: `./alongBed.js` does not exist.
 *
 * **Validates: Requirements 1.5, 2.5, 2.7**
 */

const BEARING: Record<AlongSide, number> = { north: 0, east: 90, south: 180, west: 270 };
const EDGES = ['top', 'right', 'bottom', 'left'] as const;
const EPS = 1e-9;

const scenario = fc
  .record({
    ox: fc.integer({ min: -20, max: 20 }),
    oy: fc.integer({ min: -20, max: 20 }),
    w: fc.integer({ min: 4, max: 100 }),
    h: fc.integer({ min: 4, max: 100 }),
    northAngle: fc.integer({ min: 0, max: 359 }),
    along: fc.constantFrom<AlongSide>('north', 'east', 'south', 'west'),
    a: fc.double({ min: 0.5, max: 1, noNaN: true }),
    b: fc.double({ min: 0.5, max: 1, noNaN: true }),
  })
  .map((s) => {
    // Only exact multiples of 90 are checked against an independent edge lookup.
    const northAngle = Math.round(s.northAngle / 90) * 90 % 360;
    const q = Math.round(compassToPage(BEARING[s.along], northAngle) / 90) % 4;
    const edge = EDGES[q]!;
    const edgeLen = edge === 'top' || edge === 'bottom' ? s.w : s.h;
    const across = edge === 'top' || edge === 'bottom' ? s.h : s.w;
    // Fitting sizes: long side <= edge length, short side <= extent across the edge.
    const long = Math.max(0.5, Math.min(edgeLen, across) * s.a);
    const short = Math.max(0.25, Math.min(long, across) * s.b);
    return { ...s, northAngle, edge, long, short };
  });

describe('alongBedRect properties', () => {
  it('rectangle has the right area, is inside the lot, touches the named edge, is parallel and centred', () => {
    fc.assert(
      fc.property(scenario, (s) => {
        const lot: Point[] = [
          [s.ox, s.oy],
          [s.ox + s.w, s.oy],
          [s.ox + s.w, s.oy + s.h],
          [s.ox, s.oy + s.h],
        ];
        const r = alongBedRect(lot, s.northAngle, { width: s.long, depth: s.short, along: s.along });
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const xs = r.polygon.map((p) => p[0]);
        const ys = r.polygon.map((p) => p[1]);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        expect(r.polygon).toHaveLength(4);
        expect((x1 - x0) * (y1 - y0)).toBeCloseTo(s.long * s.short, 6);
        expect(x0).toBeGreaterThanOrEqual(s.ox - EPS);
        expect(x1).toBeLessThanOrEqual(s.ox + s.w + EPS);
        expect(y0).toBeGreaterThanOrEqual(s.oy - EPS);
        expect(y1).toBeLessThanOrEqual(s.oy + s.h + EPS);
        expect(r.edge).toBe(s.edge);
        const horizontal = s.edge === 'top' || s.edge === 'bottom';
        if (s.edge === 'top') expect(y1).toBeCloseTo(s.oy + s.h, 9);
        if (s.edge === 'bottom') expect(y0).toBeCloseTo(s.oy, 9);
        if (s.edge === 'left') expect(x0).toBeCloseTo(s.ox, 9);
        if (s.edge === 'right') expect(x1).toBeCloseTo(s.ox + s.w, 9);
        // Long side parallel to the edge.
        if (horizontal) expect(x1 - x0).toBeGreaterThanOrEqual(y1 - y0 - EPS);
        else expect(y1 - y0).toBeGreaterThanOrEqual(x1 - x0 - EPS);
        // Centred along the edge by default.
        if (horizontal) expect((x0 + x1) / 2).toBeCloseTo(s.ox + s.w / 2, 6);
        else expect((y0 + y1) / 2).toBeCloseTo(s.oy + s.h / 2, 6);
      }),
      { numRuns: 100 },
    );
  });
});
