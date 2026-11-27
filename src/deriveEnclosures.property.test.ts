import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { withDerivedEnclosureIds } from './deriveEnclosures.js';
import { containedIn } from './geometry.js';
import { isEnclosureType, OBSTACLE_TYPES, ENCLOSURE_TYPES } from './types.js';
import type { Bed, Design, Point, Structure, StructureType } from './types.js';

const RUNS = { numRuns: 100 };

const rect = (x: number, y: number, w: number, h: number): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

const rectArb = (maxSize: number): fc.Arbitrary<Point[]> =>
  fc
    .record({
      x: fc.integer({ min: 0, max: 12 }),
      y: fc.integer({ min: 0, max: 12 }),
      w: fc.integer({ min: 1, max: maxSize }),
      h: fc.integer({ min: 1, max: maxSize }),
    })
    .map(({ x, y, w, h }) => rect(x, y, w, h));

const typeArb: fc.Arbitrary<StructureType> = fc.constantFrom<StructureType>(
  ...OBSTACLE_TYPES,
  ...ENCLOSURE_TYPES,
);

// Small grid so beds often fall inside several enclosures.
const designArb: fc.Arbitrary<Design> = fc
  .record({
    structures: fc.array(fc.tuple(typeArb, rectArb(14)), { maxLength: 6 }),
    beds: fc.array(
      fc.tuple(
        rectArb(4),
        fc.option(fc.constantFrom('s0', 's1', 's2', 'bogus', ''), { nil: undefined }),
      ),
      { maxLength: 6 },
    ),
  })
  .map(({ structures, beds }): Design => ({
    id: 'd',
    name: 'd',
    postcode: '3000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 40, 40),
    structures: structures.map(
      ([type, polygon], i): Structure => ({ id: `s${i}`, name: `S${i}`, type, polygon }),
    ),
    beds: beds.map(([polygon, enclosureId], i): Bed => {
      const bed: Bed = { id: `b${i}`, name: `B${i}`, polygon, surface: 'mulch' };
      if (enclosureId !== undefined) bed.enclosureId = enclosureId;
      return bed;
    }),
    plantPlacements: [],
  }));

describe('Enclosure_Deriver properties', () => {
  // Feature: yard-structures-and-enclosures, Property 19: The Enclosure_Deriver assigns exactly the first containing Enclosure, by structures order
  // **Validates: Requirements 5.1, 4.4, 4.5, 1.5, 8.16**
  it('Property 19: assigns exactly the first containing Enclosure, by structures order', () => {
    fc.assert(
      fc.property(designArb, (design) => {
        const out = withDerivedEnclosureIds(design);
        expect(out.beds).toHaveLength(design.beds.length);
        out.beds.forEach((bed, i) => {
          const input = design.beds[i]!;
          const first = design.structures.find(
            (s) => isEnclosureType(s.type) && containedIn(input.polygon, s.polygon),
          );
          if (first) {
            expect(bed.enclosureId).toBe(first.id);
          } else {
            expect('enclosureId' in bed).toBe(false);
          }
          // Everything else about the bed is preserved.
          expect(bed.id).toBe(input.id);
          expect(bed.polygon).toEqual(input.polygon);
        });
        expect(out.structures).toEqual(design.structures);
      }),
      RUNS,
    );
  });

  // Feature: yard-structures-and-enclosures, Property 21: The Enclosure_Deriver is idempotent
  // **Validates: Requirements 5.1, 4.4, 4.5, 1.5, 8.16**
  it('Property 21: is idempotent', () => {
    fc.assert(
      fc.property(designArb, (design) => {
        const once = withDerivedEnclosureIds(design);
        const twice = withDerivedEnclosureIds(once);
        expect(twice).toEqual(once);
      }),
      RUNS,
    );
  });
});
