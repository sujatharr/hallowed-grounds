import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ENCLOSURE_TYPES, OBSTACLE_TYPES, castsShade, isEnclosureType } from '../types.js';
import type { Design, Point, Structure, StructureType } from '../types.js';
import { activeShadowCasters, shadowCastersFor } from './sunHours.js';
import { winterShadowsFor } from './winterShadows.js';

const ALL_TYPES: readonly StructureType[] = [...OBSTACLE_TYPES, ...ENCLOSURE_TYPES];

const rectArb: fc.Arbitrary<Point[]> = fc
  .record({
    x: fc.integer({ min: 0, max: 40 }),
    y: fc.integer({ min: 0, max: 40 }),
    w: fc.integer({ min: 1, max: 15 }),
    h: fc.integer({ min: 1, max: 15 }),
  })
  .map(({ x, y, w, h }): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);

const structureArb = (id: string): fc.Arbitrary<Structure> =>
  fc
    .record({
      type: fc.constantFrom(...ALL_TYPES),
      polygon: rectArb,
      height: fc.option(fc.double({ min: 0, max: 30, noNaN: true, noDefaultInfinity: true }), { nil: undefined }),
      louvreState: fc.option(fc.constantFrom('open', 'closed'), { nil: undefined }),
    })
    .map(({ type, polygon, height, louvreState }) => {
      const s: Structure = { id, name: id, type, polygon };
      if (height !== undefined) s.height = height;
      if (louvreState !== undefined) s.louvreState = louvreState;
      return s;
    });

const designArb: fc.Arbitrary<Design> = fc
  .record({
    postcode: fc.integer({ min: 800, max: 9999 }).map((n) => String(n).padStart(4, '0')),
    northAngle: fc.integer({ min: 0, max: 359 }),
    count: fc.integer({ min: 0, max: 8 }),
  })
  .chain(({ postcode, northAngle, count }) =>
    fc.tuple(...Array.from({ length: count }, (_, i) => structureArb(`s${i}`))).map(
      (structures): Design => ({
        id: 'd1',
        name: 'd',
        postcode,
        northAngle,
        lotBoundary: [[0, 0], [60, 0], [60, 60], [0, 60]],
        structures,
        beds: [],
        plantPlacements: [],
      }),
    ),
  );

describe('shade agreement properties', () => {
  // Feature: enclosure-transmission, Property 1: Winter shadows and sun-hours casters agree
  // **Validates: Requirements 1.1, 1.2, 1.3, 1.4, 1.5, 1.6**
  it('winterShadowsFor and activeShadowCasters list the same non-enclosure ids in order', () => {
    fc.assert(
      fc.property(designArb, fc.integer({ min: 2000, max: 2100 }), (design, year) => {
        const winterIds = winterShadowsFor(design, year).map((r) => r.structureId);
        const casterIds = activeShadowCasters(shadowCastersFor(design)).map((c) => c.id);
        const expectedIds = design.structures.filter((s) => castsShade(s)).map((s) => s.id);
        const enclosureIds = new Set(design.structures.filter((s) => isEnclosureType(s.type)).map((s) => s.id));

        expect(winterIds).toEqual(casterIds);
        expect(winterIds).toEqual(expectedIds);
        expect(winterIds.some((id) => enclosureIds.has(id))).toBe(false);
        expect(casterIds.some((id) => id !== undefined && enclosureIds.has(id))).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});
