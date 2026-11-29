import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arrangeBed } from './arrangeBed.js';
import type { Bed, Design, PlantPlacement, Point } from './types.js';

const NUM_RUNS = 20;
// Positions are rounded to the millimetre, so Southness within one Row can differ by ~1.5 mm.
const SOUTH_TOL = 0.004;

const BED_ID = '33333333-3333-4333-8333-333333333333';
const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

const PLANT_IDS = ['aster', 'basil', 'clover'];
const HEIGHTS = [0.2, 0.5, 1, 2];

const uuid = (i: number): string => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;

function makeDesign(
  polygon: Point[],
  plants: { plantId: string; spread: number; position: Point }[],
  northAngle: number,
): Design {
  const bed: Bed = { id: BED_ID, name: 'Border', polygon, surface: 'mulch' };
  const plantPlacements: PlantPlacement[] = plants.map((p, i) => ({
    id: uuid(i + 1),
    plantId: p.plantId,
    bedId: BED_ID,
    position: p.position,
    spread: p.spread,
  }));
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Yard',
    postcode: '4000',
    northAngle,
    lotBoundary: rect(0, 0, 40, 40),
    structures: [],
    beds: [bed],
    plantPlacements,
  };
}

// Compass north is northAngle degrees clockwise from the top of the page; South_Vector points away.
const southOf = (northAngle: number): Point => {
  const a = (northAngle * Math.PI) / 180;
  return [-Math.sin(a), -Math.cos(a)];
};

const plantArb = fc.record({
  plantId: fc.constantFrom(...PLANT_IDS),
  spread: fc.integer({ min: 3, max: 15 }).map((n) => n / 10),
  position: fc.tuple(fc.integer({ min: 0, max: 20 }), fc.integer({ min: 0, max: 20 })) as fc.Arbitrary<Point>,
});

const scenarioArb = fc.record({
  northAngle: fc.integer({ min: 0, max: 359 }),
  w: fc.integer({ min: 6, max: 12 }),
  h: fc.integer({ min: 6, max: 12 }),
  plants: fc.array(plantArb, { minLength: 1, maxLength: 6 }),
  heightFor: fc.tuple(
    fc.constantFrom(...HEIGHTS),
    fc.constantFrom(...HEIGHTS),
    fc.constantFrom(...HEIGHTS),
  ),
});

type Scenario = typeof scenarioArb extends fc.Arbitrary<infer T> ? T : never;

function build(s: Scenario) {
  const design = makeDesign(rect(10, 10, 10 + s.w, 10 + s.h), s.plants, s.northAngle);
  const heights: Record<string, number> = {};
  PLANT_IDS.forEach((id, i) => (heights[id] = s.heightFor[i]));
  return { design, heights, south: southOf(s.northAngle) };
}

describe('arrangeBed ordering (plan-visuals)', () => {
  /** Feature: plan-visuals, Property 14: arrangeBed orders plants by Southness and height */
  it('Property 14: orders by Southness and height; equal height and plantId are adjacent in a Row', () => {
    /** **Validates: Requirements 7.7, 7.8, 7.9, 8.1** */
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const { design, heights, south } = build(s);
        const res = arrangeBed(design, BED_ID, heights, south);
        expect(res.ok).toBe(true);
        if (!res.ok) return;

        const items = res.design.plantPlacements.map((p) => ({
          id: p.id,
          plantId: p.plantId,
          h: heights[p.plantId] ?? 0,
          v: p.position[0] * south[0] + p.position[1] * south[1],
          u: p.position[0] * -south[1] + p.position[1] * south[0],
        }));

        for (const a of items) {
          for (const b of items) {
            if (a === b) continue;
            if (a.v > b.v + SOUTH_TOL) expect(a.h).toBeGreaterThanOrEqual(b.h);
            if (a.h === b.h) {
              const aFirst = a.plantId < b.plantId || (a.plantId === b.plantId && a.id < b.id);
              // The layout fills the Bed from the south, so the smaller (plantId, id) key
              // is placed first and never lies strictly further north than the other.
              if (aFirst) expect(a.v).toBeGreaterThanOrEqual(b.v - SOUTH_TOL);
            }
          }
        }

        // Group into Rows by Southness, then check each (height, plantId) group is contiguous.
        const bySouth = [...items].sort((a, b) => b.v - a.v);
        const rows: (typeof items)[] = [];
        for (const it of bySouth) {
          const row = rows[rows.length - 1];
          if (row && Math.abs(row[0].v - it.v) <= SOUTH_TOL) row.push(it);
          else rows.push([it]);
        }
        for (const row of rows) {
          const seq = [...row].sort((a, b) => a.u - b.u).map((i) => `${i.h}|${i.plantId}`);
          for (const key of new Set(seq)) {
            const first = seq.indexOf(key);
            const last = seq.lastIndexOf(key);
            for (let i = first; i <= last; i++) expect(seq[i]).toBe(key);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  /** Feature: plan-visuals, Property 15: arrangeBed is idempotent */
  it('Property 15: applying arrangeBed to its own result returns the same positions', () => {
    /** **Validates: Requirements 7.12** */
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const { design, heights, south } = build(s);
        const first = arrangeBed(design, BED_ID, heights, south);
        expect(first.ok).toBe(true);
        if (!first.ok) return;
        const second = arrangeBed(first.design, BED_ID, heights, south);
        expect(second.ok).toBe(true);
        if (!second.ok) return;
        expect(second.design.plantPlacements.map((p) => p.position)).toEqual(
          first.design.plantPlacements.map((p) => p.position),
        );
      }),
      { numRuns: NUM_RUNS },
    );
  });

  /** Feature: plan-visuals, Property 16: arrangeBed reports does_not_fit without mutating */
  it('Property 16: does_not_fit leaves the Design untouched', () => {
    /** **Validates: Requirements 8.1, 8.4, 12.7** */
    const tooSmall = fc.record({
      northAngle: fc.integer({ min: 0, max: 359 }),
      side: fc.integer({ min: 1, max: 5 }).map((n) => n / 10), // 0.1..0.5 m square
      plants: fc.array(plantArb, { minLength: 2, maxLength: 5 }).map((ps) =>
        ps.map((p) => ({ ...p, spread: Math.max(p.spread, 0.8) })),
      ),
    });
    const degenerate = fc.constantFrom<Point[]>(
      [],
      [[1, 1]],
      [
        [1, 1],
        [5, 5],
      ],
      [
        [1, 1],
        [2, 2],
        [3, 3],
      ],
      rect(1, 1, 1, 5),
    );
    const badBed = fc.oneof(
      tooSmall.map((t) => ({ ...t, polygon: rect(10, 10, 10 + t.side, 10 + t.side) })),
      fc
        .record({
          northAngle: fc.integer({ min: 0, max: 359 }),
          polygon: degenerate,
          plants: fc.array(plantArb, { minLength: 1, maxLength: 4 }),
        })
        .map((d) => d),
    );

    fc.assert(
      fc.property(badBed, (b) => {
        const design = makeDesign(b.polygon, b.plants, b.northAngle);
        const before = JSON.parse(JSON.stringify(design));
        const res = arrangeBed(design, BED_ID, { aster: 1, basil: 2, clover: 3 }, southOf(b.northAngle));
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.kind).toBe('does_not_fit');
        expect(design).toEqual(before);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
