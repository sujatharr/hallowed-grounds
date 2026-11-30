import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addBed, addStructure } from './operations.js';
import { DEFAULT_HEIGHTS, MAX_STRUCTURE_HEIGHT, MIN_STRUCTURE_HEIGHT } from './structureHeight.js';
import { ENCLOSURE_TYPES, OBSTACLE_TYPES } from './types.js';
import type { Design, Point, StructureType } from './types.js';

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

const NEW_ID = '44444444-4444-4444-8444-444444444444';
const ALL_TYPES: StructureType[] = [...OBSTACLE_TYPES, ...ENCLOSURE_TYPES];
const anyTypeArb = fc.constantFrom<StructureType>(...ALL_TYPES);
const heightArb = fc.double({ min: MIN_STRUCTURE_HEIGHT, max: MAX_STRUCTURE_HEIGHT, noNaN: true });

function design(): Design {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Yard',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 40, 40),
    structures: [{ id: '55555555-5555-4555-8555-555555555555', name: 'existing', type: 'shed', polygon: rect(10, 10, 14, 14) }],
    beds: [
      { id: '33333333-3333-4333-8333-333333333333', name: 'bed', polygon: rect(20, 20, 24, 24), surface: 'mulch' },
    ],
    plantPlacements: [],
  };
}

// Rectangles that may lie inside the lot, overlap the existing items, or leave the lot.
const polygonArb = fc
  .record({
    x: fc.integer({ min: -5, max: 42 }),
    y: fc.integer({ min: -5, max: 42 }),
    w: fc.integer({ min: 1, max: 12 }),
    h: fc.integer({ min: 1, max: 12 }),
  })
  .map((r) => rect(r.x, r.y, r.x + r.w, r.y + r.h));
const nameArb = fc.constantFrom('cand', 'existing', 'bed');

describe('addStructure stored height', () => {
  it('// Feature: yard-structures-and-enclosures, Property 31: Stored height is the explicit value, else the default for the type', () => {
    // **Validates: Requirements 15.3, 15.4, 15.8, 8.18, 8.21**
    fc.assert(
      fc.property(anyTypeArb, polygonArb, nameArb, heightArb, (type, polygon, name, height) => {
        const d = design();
        const withDefault = addStructure(d, { name, type, polygon }, NEW_ID);
        const withExplicit = addStructure(d, { name, type, polygon, height }, NEW_ID);

        // Req 8.21: height never changes acceptance, and a rejection is identical.
        expect(withExplicit.ok).toBe(withDefault.ok);
        if (!withDefault.ok) {
          expect(withExplicit).toEqual(withDefault);
        } else if (withExplicit.ok) {
          const added = (r: typeof withDefault) => r.design.structures[r.design.structures.length - 1];
          expect(added(withDefault).height).toBe(DEFAULT_HEIGHTS[type]);
          expect(added(withExplicit).height).toBe(height);
        }

        // addBed ignores height: the same bed input is judged identically with or without it.
        const bedInput = { name, polygon, surface: 'mulch' as const };
        const bedPlain = addBed(d, bedInput, NEW_ID);
        const bedWithHeight = addBed(d, { ...bedInput, height } as typeof bedInput, NEW_ID);
        expect(bedWithHeight).toEqual(bedPlain);
      }),
      { numRuns: 200 },
    );
  });

  describe('default height table (Req 15.2)', () => {
    const expected: Partial<Record<StructureType, number>> = {
      house: 5,
      shed: 2.5,
      fence: 1.8,
      glasshouse: 2.5,
      shade_house: 2.5,
      netted_enclosure: 2,
      water_tank: 2,
      compost_bin: 1,
      seating: 0.5,
      patio: 0,
      path: 0,
    };

    for (const type of ALL_TYPES) {
      it(`${type} without height stores ${expected[type]}`, () => {
        const r = addStructure(design(), { name: 'cand', type, polygon: rect(30, 30, 33, 33) }, NEW_ID);
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.design.structures.at(-1)?.height).toBe(expected[type]);
      });

      for (const height of [0, 30]) {
        it(`${type} with explicit height ${height} stores it unchanged`, () => {
          const r = addStructure(design(), { name: 'cand', type, polygon: rect(30, 30, 33, 33), height }, NEW_ID);
          expect(r.ok).toBe(true);
          if (r.ok) expect(r.design.structures.at(-1)?.height).toBe(height);
        });
      }
    }
  });
});
