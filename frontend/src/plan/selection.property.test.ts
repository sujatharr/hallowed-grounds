import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { hitTest } from './selection';
import type { Design, Point } from '../api/types';

// Axis-aligned rectangles and circles on a small integer grid, so the oracle below is exact
// and overlaps between plants, beds and structures are frequent.
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const rectArb: fc.Arbitrary<Rect> = fc.record({
  x: fc.integer({ min: 0, max: 10 }),
  y: fc.integer({ min: 0, max: 10 }),
  w: fc.integer({ min: 1, max: 8 }),
  h: fc.integer({ min: 1, max: 8 }),
});

const circleArb = fc.record({
  x: fc.integer({ min: 0, max: 10 }),
  y: fc.integer({ min: 0, max: 10 }),
  diameter: fc.integer({ min: 1, max: 5 }).map((n) => n * 2), // even, so the radius is an integer
});

const pointArb: fc.Arbitrary<Point> = fc.tuple(
  fc.integer({ min: 0, max: 40 }).map((n) => n / 2),
  fc.integer({ min: 0, max: 40 }).map((n) => n / 2),
);

const polygonOf = (r: Rect): Point[] => [
  [r.x, r.y],
  [r.x + r.w, r.y],
  [r.x + r.w, r.y + r.h],
  [r.x, r.y + r.h],
];

const inRect = (r: Rect, p: Point): boolean =>
  p[0] >= r.x && p[0] <= r.x + r.w && p[1] >= r.y && p[1] <= r.y + r.h;

const designArb = fc
  .record({
    beds: fc.array(rectArb, { maxLength: 4 }),
    structures: fc.array(rectArb, { maxLength: 4 }),
    plants: fc.array(circleArb, { maxLength: 4 }),
  })
  .map(({ beds, structures, plants }) => ({
    rects: { beds, structures },
    plants,
    design: {
      id: 'd',
      name: 'd',
      postcode: '2000',
      northAngle: 0,
      lotBoundary: [],
      structures: structures.map((r, i) => ({
        id: `s${i}`,
        name: `s${i}`,
        type: 'shed' as const,
        polygon: polygonOf(r),
      })),
      beds: beds.map((r, i) => ({
        id: `b${i}`,
        name: `b${i}`,
        polygon: polygonOf(r),
        surface: 'mulch' as const,
      })),
      plantPlacements: plants.map((c, i) => ({
        id: `p${i}`,
        plantId: 'x',
        bedId: 'b0',
        position: [c.x, c.y] as Point,
        spread: c.diameter,
      })),
    } satisfies Design,
  }));

describe('hitTest', () => {
  // Feature: haunted-ui, Property 17: hit testing always prefers plant, then bed, then structure, among overlapping items
  // **Validates: Requirements 18.1, 18.9**
  it('prefers plant over bed over structure and returns null only when nothing contains the point', () => {
    fc.assert(
      fc.property(designArb, pointArb, ({ rects, plants, design }, point) => {
        const plantHit = plants.some(
          (c) => Math.hypot(point[0] - c.x, point[1] - c.y) <= c.diameter / 2,
        );
        const bedHit = rects.beds.some((r) => inRect(r, point));
        const structureHit = rects.structures.some((r) => inRect(r, point));

        const result = hitTest(design, point);

        if (plantHit) expect(result?.kind).toBe('plant');
        else if (bedHit) expect(result?.kind).toBe('bed');
        else if (structureHit) expect(result?.kind).toBe('structure');
        else expect(result).toBeNull();

        // The returned item really contains the point.
        if (result) {
          const idx = Number(result.id.slice(1));
          if (result.kind === 'plant') {
            const c = plants[idx];
            expect(Math.hypot(point[0] - c.x, point[1] - c.y)).toBeLessThanOrEqual(c.diameter / 2);
          } else if (result.kind === 'bed') {
            expect(inRect(rects.beds[idx], point)).toBe(true);
          } else {
            expect(inRect(rects.structures[idx], point)).toBe(true);
          }
        }
      }),
      { numRuns: 100 },
    );
  });
});
