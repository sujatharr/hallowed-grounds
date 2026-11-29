import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arrangeBed } from '../src/arrangeBed.js';
import { circleOvershoot, EPS } from '../src/geometry.js';
import type { Design, Point } from '../src/types.js';

// Preservation (plan-visuals-polish task 2). These PASS on unfixed code and must still pass
// after the Tidy bed fix. They hold for any layout, so they say nothing about row centring.
// Validates: Requirements 3.1, 3.2, 3.3
const PLANT_IDS = ['aster', 'basil', 'clover'];
const SOUTH_TOL = 0.004; // positions are rounded to 1 mm

/** Convex polygon: 3 to 6 vertices on an ellipse, in counter-clockwise order. */
const convexBedArb: fc.Arbitrary<Point[]> = fc
  .record({
    cx: fc.integer({ min: 5, max: 20 }),
    cy: fc.integer({ min: 5, max: 20 }),
    rx: fc.integer({ min: 5, max: 60 }).map((n) => n / 10),
    ry: fc.integer({ min: 5, max: 60 }).map((n) => n / 10),
    angles: fc.uniqueArray(fc.integer({ min: 0, max: 359 }), { minLength: 3, maxLength: 6 }),
  })
  .map(({ cx, cy, rx, ry, angles }) =>
    [...angles]
      .sort((a, b) => a - b)
      .map((a): Point => {
        const t = (a * Math.PI) / 180;
        return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)];
      }),
  );

const plantArb = fc.record({
  plantId: fc.constantFrom(...PLANT_IDS),
  spread: fc.integer({ min: 2, max: 12 }).map((n) => n / 10),
});

const scenarioArb = fc.record({
  polygon: convexBedArb,
  plants: fc.array(plantArb, { minLength: 1, maxLength: 6 }),
  heights: fc.tuple(
    fc.constantFrom(0.2, 0.5, 1, 2),
    fc.constantFrom(0.2, 0.5, 1, 2),
    fc.constantFrom(0.2, 0.5, 1, 2),
  ),
  angle: fc.integer({ min: 0, max: 359 }),
});

type Scenario = typeof scenarioArb extends fc.Arbitrary<infer T> ? T : never;

function build(s: Scenario) {
  const design: Design = {
    id: 'd',
    name: 'D',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: [
      [-5, -5],
      [60, -5],
      [60, 60],
      [-5, 60],
    ],
    structures: [],
    beds: [{ id: 'b', name: 'B', polygon: s.polygon, surface: 'mulch' }],
    plantPlacements: s.plants.map((p, i) => ({
      id: `pl${i}`,
      plantId: p.plantId,
      bedId: 'b',
      position: [0, 0] as Point,
      spread: p.spread,
    })),
  };
  const heights: Record<string, number> = {};
  PLANT_IDS.forEach((id, i) => (heights[id] = s.heights[i]));
  const rad = (s.angle * Math.PI) / 180;
  const south: Point = [Math.cos(rad), Math.sin(rad)];
  return { design, heights, south };
}

describe('arrangeBed preservation over convex polygons and random south vectors', () => {
  it('keeps containment, no overlap, tallest south, grouping and idempotence; does_not_fit leaves the Design unchanged', () => {
    let fitted = 0;
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const { design, heights, south } = build(s);
        const before = JSON.parse(JSON.stringify(design));
        const res = arrangeBed(design, 'b', heights, south);
        expect(design).toEqual(before); // input never mutated

        if (!res.ok) {
          expect(res.kind).toBe('does_not_fit');
          expect('design' in res).toBe(false);
          return;
        }
        fitted++;
        const placed = res.design.plantPlacements;
        expect(placed).toHaveLength(design.plantPlacements.length);
        placed.forEach((p, i) => {
          const orig = design.plantPlacements[i];
          expect([p.id, p.plantId, p.bedId, p.spread]).toEqual([orig.id, orig.plantId, orig.bedId, orig.spread]);
        });

        // 3.1: inside the bed, no overlap.
        for (const p of placed) {
          expect(circleOvershoot(p.position, p.spread / 2, s.polygon)).toBeLessThanOrEqual(0);
        }
        for (let i = 0; i < placed.length; i++) {
          for (let j = i + 1; j < placed.length; j++) {
            const d = Math.hypot(
              placed[i].position[0] - placed[j].position[0],
              placed[i].position[1] - placed[j].position[1],
            );
            expect(d).toBeGreaterThanOrEqual(placed[i].spread / 2 + placed[j].spread / 2 - EPS);
          }
        }

        // 3.1: a plant that lies further south is never shorter than one further north.
        const items = placed.map((p) => ({
          h: heights[p.plantId],
          v: p.position[0] * south[0] + p.position[1] * south[1],
        }));
        for (const a of items) {
          for (const b of items) {
            if (a !== b && a.v > b.v + SOUTH_TOL) expect(a.h).toBeGreaterThanOrEqual(b.h);
          }
        }

        // 3.1: within a row, equal-height same-plant plants are contiguous along the row.
        const rowDir: Point = [-south[1], south[0]];
        const rich = placed.map((p) => ({
          key: `${heights[p.plantId]}|${p.plantId}`,
          v: p.position[0] * south[0] + p.position[1] * south[1],
          u: p.position[0] * rowDir[0] + p.position[1] * rowDir[1],
        }));
        const bySouth = [...rich].sort((a, b) => b.v - a.v);
        const rows: (typeof rich)[] = [];
        for (const it of bySouth) {
          const row = rows[rows.length - 1];
          if (row && Math.abs(row[0].v - it.v) <= SOUTH_TOL) row.push(it);
          else rows.push([it]);
        }
        for (const row of rows) {
          const seq = [...row].sort((a, b) => a.u - b.u).map((i) => i.key);
          for (const key of new Set(seq)) {
            for (let i = seq.indexOf(key); i <= seq.lastIndexOf(key); i++) expect(seq[i]).toBe(key);
          }
        }

        // 3.2: idempotent.
        const again = arrangeBed(res.design, 'b', heights, south);
        expect(again.ok).toBe(true);
        if (again.ok) {
          expect(again.design.plantPlacements.map((p) => p.position)).toEqual(
            placed.map((p) => p.position),
          );
        }
      }),
      { numRuns: 40 },
    );
    expect(fitted).toBeGreaterThan(0); // the property exercised the success path at least once
  });
});
