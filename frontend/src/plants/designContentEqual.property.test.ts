import { describe, it } from 'vitest';
import fc from 'fast-check';
import { designContentEqual } from './designContentEqual';
import type { Bed, Design, PlantPlacement, Point, Structure } from '../api/types';

const coord = fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true });
const pointArb: fc.Arbitrary<Point> = fc.tuple(coord, coord);
const polygonArb = fc.array(pointArb, { minLength: 3, maxLength: 5 });
const idArb = fc.string({ minLength: 1, maxLength: 6 });

const bedArb: fc.Arbitrary<Bed> = fc.record(
  {
    id: idArb,
    name: fc.string({ maxLength: 8 }),
    polygon: polygonArb,
    surface: fc.constantFrom('mulch' as const, 'gravel' as const),
    enclosureId: idArb,
  },
  { requiredKeys: ['id', 'name', 'polygon', 'surface'] },
);

const structureArb: fc.Arbitrary<Structure> = fc.record(
  {
    id: idArb,
    name: fc.string({ maxLength: 8 }),
    type: fc.constantFrom('house' as const, 'shed' as const, 'fence' as const, 'glasshouse' as const),
    polygon: polygonArb,
    height: fc.double({ min: 0, max: 30, noNaN: true }),
  },
  { requiredKeys: ['id', 'name', 'type', 'polygon'] },
);

const placementArb: fc.Arbitrary<PlantPlacement> = fc.record({
  id: idArb,
  plantId: idArb,
  bedId: idArb,
  position: pointArb,
  spread: fc.double({ min: 0.01, max: 150, noNaN: true }),
});

const designArb: fc.Arbitrary<Design> = fc.record(
  {
    id: idArb,
    name: fc.string({ maxLength: 8 }),
    postcode: fc.string({ maxLength: 8 }),
    northAngle: fc.integer({ min: 0, max: 359 }),
    lotBoundary: polygonArb,
    structures: fc.array(structureArb, { maxLength: 3 }),
    beds: fc.array(bedArb, { maxLength: 3 }),
    plantPlacements: fc.array(placementArb, { maxLength: 3 }),
    hasPets: fc.boolean(),
  },
  { requiredKeys: ['id', 'name', 'postcode', 'northAngle', 'lotBoundary', 'structures', 'beds', 'plantPlacements'] },
);

// Each mutation changes exactly one compared field, and always yields a different value.
const mutations: Array<(d: Design, bed: Bed, s: Structure, p: PlantPlacement) => Design> = [
  (d) => ({ ...d, id: d.id + 'x' }),
  (d, bed) => ({ ...d, beds: [...d.beds, bed] }),
  (d, _b, s) => ({ ...d, structures: [...d.structures, s] }),
  (d, _b, _s, p) => ({ ...d, plantPlacements: [...d.plantPlacements, p] }),
  (d) => ({ ...d, hasPets: !(d.hasPets ?? false) }),
  (d) => ({ ...d, postcode: d.postcode + 'x' }),
  (d) => ({ ...d, northAngle: (d.northAngle + 1) % 360 }),
];

describe('designContentEqual properties', () => {
  // Feature: haunted-ui, Property 23: design content comparison reports "unchanged" only for equal designs
  // **Validates: Requirements 14.8, 14.9**
  it('is reflexive and true for a structural clone', () => {
    fc.assert(
      fc.property(designArb, (d) => designContentEqual(d, d) && designContentEqual(d, structuredClone(d))),
      { numRuns: 100 },
    );
  });

  // Feature: haunted-ui, Property 23: design content comparison reports "unchanged" only for equal designs
  // **Validates: Requirements 14.8, 14.9**
  it('is false after any single change to a compared field', () => {
    fc.assert(
      fc.property(
        designArb,
        bedArb,
        structureArb,
        placementArb,
        fc.integer({ min: 0, max: mutations.length - 1 }),
        (d, bed, s, p, i) => !designContentEqual(d, mutations[i](d, bed, s, p)),
      ),
      { numRuns: 100 },
    );
  });

  // Feature: haunted-ui, Property 23: design content comparison reports "unchanged" only for equal designs
  // **Validates: Requirements 14.8, 14.9**
  it('is symmetric', () => {
    fc.assert(
      fc.property(
        designArb,
        designArb,
        fc.boolean(),
        (a, b, useClone) => {
          const other = useClone ? structuredClone(a) : b;
          return designContentEqual(a, other) === designContentEqual(other, a);
        },
      ),
      { numRuns: 100 },
    );
  });
});
