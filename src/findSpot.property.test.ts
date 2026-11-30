/**
 * Property tests for find_spot (designer-polish task 5).
 *
 * Feature: designer-polish
 * Property 4: Candidates are legal. Checked with an independent implementation (axis-aligned
 * boxes and edge gaps), not with the code under test.
 * Property 7: Candidates are never undersized.
 * **Validates: Requirements 2.5, 2.7, 2.8, 2.9, 2.10, 2.21, 14.1, 14.2, 14.3, 14.7**
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { findSpot } from './findSpot.js';
import type { Candidate } from './findSpot.js';
import type { Design, Point } from './types.js';

const YEAR = 2025;
const NUM_RUNS = 20;

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

const poly = (b: Box): Point[] => [
  [b.x0, b.y0],
  [b.x1, b.y0],
  [b.x1, b.y1],
  [b.x0, b.y1],
];

const boxArb = (lotW: number, lotH: number): fc.Arbitrary<Box> =>
  fc
    .record({
      x: fc.integer({ min: 0, max: Math.max(0, lotW - 2) }),
      y: fc.integer({ min: 0, max: Math.max(0, lotH - 2) }),
      w: fc.integer({ min: 1, max: 6 }),
      h: fc.integer({ min: 1, max: 6 }),
    })
    .map(({ x, y, w, h }) => ({ x0: x, y0: y, x1: Math.min(lotW, x + w), y1: Math.min(lotH, y + h) }))
    .filter((b) => b.x1 - b.x0 >= 1 && b.y1 - b.y0 >= 1);

interface Scenario {
  design: Design;
  structures: Box[];
  beds: Box[];
  keptTrees: { x: number; y: number; r: number }[];
  fence?: Box;
  area?: Box;
  width: number;
  depth: number;
}

const scenarioArb: fc.Arbitrary<Scenario> = fc
  .record({
    lotW: fc.integer({ min: 10, max: 22 }),
    lotH: fc.integer({ min: 10, max: 22 }),
    angle: fc.integer({ min: 0, max: 359 }),
    width: fc.integer({ min: 2, max: 8 }).map((n) => n / 2),
    depth: fc.integer({ min: 2, max: 8 }).map((n) => n / 2),
    withPool: fc.boolean(),
    withArea: fc.boolean(),
  })
  .chain((base) =>
    fc
      .record({
        structures: fc.array(boxArb(base.lotW, base.lotH), { maxLength: 2 }),
        beds: fc.array(boxArb(base.lotW, base.lotH), { maxLength: 2 }),
        trees: fc.array(
          fc.record({
            x: fc.integer({ min: 1, max: base.lotW - 1 }),
            y: fc.integer({ min: 1, max: base.lotH - 1 }),
            r: fc.integer({ min: 1, max: 3 }).map((n) => n / 2),
          }),
          { maxLength: 2 },
        ),
        pool: boxArb(base.lotW - 2, base.lotH - 2).map((b) => ({ x0: b.x0 + 1, y0: b.y0 + 1, x1: b.x1 + 1, y1: b.y1 + 1 })),
        area: boxArb(base.lotW, base.lotH),
      })
      .map((extra): Scenario => {
        const fence: Box | undefined = base.withPool
          ? { x0: extra.pool.x0 - 0.5, y0: extra.pool.y0 - 0.5, x1: extra.pool.x1 + 0.5, y1: extra.pool.y1 + 0.5 }
          : undefined;
        const design: Design = {
          id: 'prop',
          name: 'Prop',
          postcode: '4000',
          northAngle: base.angle,
          lotBoundary: poly({ x0: 0, y0: 0, x1: base.lotW, y1: base.lotH }),
          structures: [
            ...extra.structures.map((b, i) => ({
              id: `s${i}`,
              name: `S${i}`,
              type: 'house' as const,
              polygon: poly(b),
              height: 3,
            })),
            ...(base.withPool && fence
              ? [
                  { id: 'pool', name: 'Pool', type: 'pool' as const, polygon: poly(extra.pool) },
                  { id: 'fence', name: 'Fence', type: 'pool_fence' as const, polygon: poly(fence) },
                ]
              : []),
          ],
          beds: extra.beds.map((b, i) => ({ id: `b${i}`, name: `B${i}`, polygon: poly(b), surface: 'mulch' as const })),
          plantPlacements: [],
          trees: extra.trees.map((t, i) => ({
            id: `t${i}`,
            name: `T${i}`,
            position: [t.x, t.y] as Point,
            height: 4,
            spread: t.r * 2,
            kind: 'broadleaf' as const,
            castsShade: true as const,
            keep: true,
          })),
          areas: base.withArea ? [{ id: 'area', name: 'area', x: extra.area.x0, y: extra.area.y0, width: extra.area.x1 - extra.area.x0, depth: extra.area.y1 - extra.area.y0 }] : [],
        };
        const result: Scenario = {
          design,
          structures: [...extra.structures, ...(base.withPool ? [extra.pool] : [])],
          beds: extra.beds,
          keptTrees: extra.trees,
          width: base.width,
          depth: base.depth,
        };
        if (fence) result.fence = fence;
        if (base.withArea) result.area = extra.area;
        return result;
      }),
  );

const overlap = (a: Box, b: Box): boolean => a.x0 < b.x1 - 1e-9 && a.x1 > b.x0 + 1e-9 && a.y0 < b.y1 - 1e-9 && a.y1 > b.y0 + 1e-9;
const boxOf = (c: Candidate): Box => ({ x0: c.x, y0: c.y, x1: c.x + c.width, y1: c.y + c.depth });
const gap = (a: Box, b: Box): number => Math.hypot(Math.max(a.x0 - b.x1, b.x0 - a.x1, 0), Math.max(a.y0 - b.y1, b.y0 - a.y1, 0));

describe('find_spot properties', () => {
  it('Property 4: every candidate is legal', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const r = findSpot(s.design, { width: s.width, depth: s.depth, ...(s.area ? { area: 'area' } : {}), limit: 12 }, YEAR);
        if (!r.ok) throw new Error(r.message);
        const lot: Box = { x0: 0, y0: 0, x1: s.design.lotBoundary[2]![0], y1: s.design.lotBoundary[2]![1] };
        for (const c of r.candidates) {
          const b = boxOf(c);
          // inside the lot
          expect(b.x0).toBeGreaterThanOrEqual(lot.x0 - 1e-9);
          expect(b.y0).toBeGreaterThanOrEqual(lot.y0 - 1e-9);
          expect(b.x1).toBeLessThanOrEqual(lot.x1 + 1e-9);
          expect(b.y1).toBeLessThanOrEqual(lot.y1 + 1e-9);
          // inside the area
          if (s.area) {
            expect(b.x0).toBeGreaterThanOrEqual(s.area.x0 - 1e-9);
            expect(b.y0).toBeGreaterThanOrEqual(s.area.y0 - 1e-9);
            expect(b.x1).toBeLessThanOrEqual(s.area.x1 + 1e-9);
            expect(b.y1).toBeLessThanOrEqual(s.area.y1 + 1e-9);
          }
          // no solid, bed or kept tree
          for (const o of [...s.structures, ...s.beds]) expect(overlap(b, o)).toBe(false);
          for (const t of s.keptTrees) {
            const d = Math.hypot(Math.max(b.x0 - t.x, 0, t.x - b.x1), Math.max(b.y0 - t.y, 0, t.y - b.y1));
            expect(d).toBeGreaterThanOrEqual(t.r - 1e-9);
          }
          // at least 0.9 m from the pool fence
          if (s.fence) expect(gap(b, s.fence)).toBeGreaterThanOrEqual(0.9 - 1e-6);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Property 7: every candidate is exactly the requested size, so never undersized', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const r = findSpot(s.design, { width: s.width, depth: s.depth, limit: 12 }, YEAR);
        if (!r.ok) throw new Error(r.message);
        for (const c of r.candidates) {
          if (c.rotation === 0) {
            expect(Math.abs(c.width - s.width)).toBeLessThanOrEqual(0.001);
            expect(Math.abs(c.depth - s.depth)).toBeLessThanOrEqual(0.001);
          } else {
            expect(Math.abs(c.width - s.depth)).toBeLessThanOrEqual(0.001);
            expect(Math.abs(c.depth - s.width)).toBeLessThanOrEqual(0.001);
          }
          expect(Math.min(c.width, c.depth)).toBeGreaterThanOrEqual(Math.min(s.width, s.depth) - 0.001);
          expect(Math.max(c.width, c.depth)).toBeGreaterThanOrEqual(Math.max(s.width, s.depth) - 0.001);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
