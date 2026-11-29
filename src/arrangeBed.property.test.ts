import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arrangeBed } from './arrangeBed.js';
import { circleOvershoot, EPS } from './geometry.js';
import type { Design, Point } from './types.js';

const PLANT_IDS = ['p1', 'p2', 'p3', 'p4'];

const rect = (x: number, y: number, w: number, h: number): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

interface Scenario {
  design: Design;
  heights: Record<string, number>;
  south: Point;
  targetBed: string;
  targetPolygon: Point[];
}

const scenarioArb: fc.Arbitrary<Scenario> = fc
  .record({
    w: fc.integer({ min: 1, max: 12 }),
    h: fc.integer({ min: 1, max: 12 }),
    otherCount: fc.integer({ min: 1, max: 4 }),
    spreads: fc.array(fc.integer({ min: 2, max: 20 }).map((n) => n / 10), {
      minLength: 0,
      maxLength: 8,
    }),
    plantChoices: fc.array(fc.constantFrom(...PLANT_IDS), { minLength: 8, maxLength: 8 }),
    heightValues: fc.array(fc.integer({ min: 0, max: 30 }).map((n) => n / 2), {
      minLength: 4,
      maxLength: 4,
    }),
    angle: fc.integer({ min: 0, max: 359 }),
    junk: fc.array(fc.tuple(fc.integer({ min: -5, max: 30 }), fc.integer({ min: -5, max: 30 })), {
      minLength: 16,
      maxLength: 16,
    }),
  })
  .map(({ w, h, otherCount, spreads, plantChoices, heightValues, angle, junk }) => {
    const targetPolygon = rect(0, 0, w, h);
    const beds = [
      { id: 'target', name: 'Target', polygon: targetPolygon, surface: 'mulch' as const },
      { id: 'other', name: 'Other', polygon: rect(50, 50, 10, 10), surface: 'gravel' as const },
    ];
    const targetPlants = spreads.map((spread, i) => ({
      id: `t${i}`,
      plantId: plantChoices[i],
      bedId: 'target',
      position: junk[i] as Point,
      spread,
    }));
    const otherPlants = Array.from({ length: otherCount }, (_, i) => ({
      id: `o${i}`,
      plantId: plantChoices[i],
      bedId: 'other',
      position: junk[8 + i] as Point,
      spread: 0.5,
    }));
    // Interleave so that other-bed placements sit between target placements.
    const plantPlacements = [...otherPlants.slice(0, 1), ...targetPlants, ...otherPlants.slice(1)];
    const design: Design = {
      id: 'd',
      name: 'D',
      postcode: '2000',
      northAngle: 0,
      lotBoundary: rect(0, 0, 100, 100),
      structures: [],
      beds,
      plantPlacements,
    };
    const heights = Object.fromEntries(PLANT_IDS.map((id, i) => [id, heightValues[i]]));
    const rad = (angle * Math.PI) / 180;
    const south: Point = [Math.cos(rad), Math.sin(rad)];
    return { design, heights, south, targetBed: 'target', targetPolygon };
  });

describe('arrangeBed properties', () => {
  // Feature: plan-visuals, Property 12: arrangeBed keeps other beds and non-position fields unchanged
  it('Property 12: leaves other beds and non-position fields unchanged', () => {
    fc.assert(
      fc.property(scenarioArb, ({ design, heights, south, targetBed }) => {
        const result = arrangeBed(design, targetBed, heights, south);
        if (!result.ok) {
          expect(result.kind).toBe('does_not_fit');
          expect('design' in result).toBe(false);
          return;
        }
        const out = result.design;
        expect(out.plantPlacements).toHaveLength(design.plantPlacements.length);
        design.plantPlacements.forEach((before, i) => {
          const after = out.plantPlacements[i];
          if (before.bedId !== targetBed) {
            expect(after).toBe(before); // reference-equal
          } else {
            expect(after.id).toBe(before.id);
            expect(after.plantId).toBe(before.plantId);
            expect(after.bedId).toBe(before.bedId);
            expect(after.spread).toBe(before.spread);
          }
        });
        expect(out.beds).toBe(design.beds);
        expect(out.structures).toBe(design.structures);
      }),
      { numRuns: 20 },
    );
  });

  // Feature: plan-visuals, Property 13: arrangeBed produces non-overlapping, contained circles
  it('Property 13: circles are inside the bed and do not overlap', () => {
    fc.assert(
      fc.property(scenarioArb, ({ design, heights, south, targetBed, targetPolygon }) => {
        const result = arrangeBed(design, targetBed, heights, south);
        if (!result.ok) return; // only successful arrangements are constrained
        const circles = result.design.plantPlacements
          .filter((p) => p.bedId === targetBed)
          .map((p) => ({ c: p.position, r: p.spread / 2 }));
        for (const { c, r } of circles) {
          expect(circleOvershoot(c, r, targetPolygon)).toBeLessThanOrEqual(0);
        }
        for (let i = 0; i < circles.length; i++) {
          for (let j = i + 1; j < circles.length; j++) {
            const d = Math.hypot(
              circles[i].c[0] - circles[j].c[0],
              circles[i].c[1] - circles[j].c[1],
            );
            expect(d).toBeGreaterThanOrEqual(circles[i].r + circles[j].r - EPS);
          }
        }
      }),
      { numRuns: 20 },
    );
  });
});
