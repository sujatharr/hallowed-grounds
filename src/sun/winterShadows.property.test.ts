import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { resolveHeight } from '../structureHeight.js';
import { ENCLOSURE_TYPES, OBSTACLE_TYPES, isEnclosureType } from '../types.js';
import type { Design, Point, Structure, StructureType } from '../types.js';
import { locationForPostcode } from './location.js';
import { shadowPolygon } from './shadow.js';
import { defaultAnalysisDates, sampleSunDay } from './sunPosition.js';
import type { SunSample } from './sunPosition.js';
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
    })
    .map(({ type, polygon, height }) => {
      const s: Structure = { id, name: id, type, polygon };
      if (height !== undefined) s.height = height;
      return s;
    });

const designArb: fc.Arbitrary<Design> = fc
  .record({
    postcode: fc.oneof(
      fc.integer({ min: 800, max: 9999 }).map((n) => String(n).padStart(4, '0')),
      fc.constantFrom('abc', '', '12345'),
    ),
    northAngle: fc.integer({ min: 0, max: 359 }),
    count: fc.integer({ min: 0, max: 6 }),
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

describe('winterShadowsFor properties', () => {
  // Feature: haunted-ui, Property 5: winterShadows excludes enclosures and matches shadowPolygon at the highest-altitude 21 June sample
  // **Validates: Requirements 8.2, 8.4, 8.5, 8.12**
  it('has one entry per non-enclosure structure, each matching shadowPolygon at the best sample', () => {
    fc.assert(
      fc.property(designArb, fc.integer({ min: 2000, max: 2100 }), (design, year) => {
        const result = winterShadowsFor(design, year);

        const expectedStructures = design.structures.filter((s) => !isEnclosureType(s.type));
        expect(result.map((r) => r.structureId)).toEqual(expectedStructures.map((s) => s.id));

        const samples = sampleSunDay(locationForPostcode(design.postcode), defaultAnalysisDates(year)[2]!);
        let best: SunSample | undefined;
        for (const s of samples) {
          if (s.sunUp && (best === undefined || s.altitudeDeg > best.altitudeDeg)) best = s;
        }

        result.forEach((entry, i) => {
          const s = expectedStructures[i]!;
          const expected = best ? shadowPolygon(s.polygon, resolveHeight(s), best, design.northAngle) : [];
          expect(entry.polygon).toEqual(expected);
        });
      }),
      { numRuns: 100 },
    );
  });
});
