import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { plantsInBed, bedsProtectedBy } from './counts';
import type { Bed, Design, PlantPlacement } from '../api/types';

// Small id pool so that matches, misses and duplicates all occur often.
const idArb = fc.constantFrom('a', 'b', 'c', 'd');

const bedArb: fc.Arbitrary<Bed> = fc.record(
  {
    id: idArb,
    name: fc.constant('bed'),
    polygon: fc.constant<[number, number][]>([]),
    surface: fc.constantFrom<'mulch' | 'gravel'>('mulch', 'gravel'),
    enclosureId: idArb,
  },
  { requiredKeys: ['id', 'name', 'polygon', 'surface'] },
);

const placementArb: fc.Arbitrary<PlantPlacement> = fc.record({
  id: fc.string(),
  plantId: fc.string(),
  bedId: idArb,
  position: fc.constant<[number, number]>([0, 0]),
  spread: fc.constant(1),
});

const designArb: fc.Arbitrary<Design> = fc.record({
  id: fc.constant('d1'),
  name: fc.constant('n'),
  postcode: fc.constant('2000'),
  northAngle: fc.constant(0),
  lotBoundary: fc.constant<[number, number][]>([]),
  structures: fc.constant([]),
  beds: fc.array(bedArb, { maxLength: 10 }),
  plantPlacements: fc.array(placementArb, { maxLength: 15 }),
});

// Feature: haunted-ui, Property 19: plants-in-bed and beds-losing-protection counts match the literal definition
describe('counting helpers properties', () => {
  /** **Validates: Requirements 19.4, 19.5, 19.8, 19.9, 19.10** */
  it('plantsInBed equals the number of placements with that bedId (0 when none)', () => {
    fc.assert(
      fc.property(designArb, fc.oneof(idArb, fc.constant('zzz')), (design, bedId) => {
        let expected = 0;
        for (const p of design.plantPlacements) if (p.bedId === bedId) expected++;
        expect(plantsInBed(design, bedId)).toBe(expected);
      }),
      { numRuns: 100 },
    );
  });

  it('bedsProtectedBy equals the number of beds with that enclosureId (0 when none)', () => {
    fc.assert(
      fc.property(designArb, fc.oneof(idArb, fc.constant('zzz')), (design, enclosureId) => {
        let expected = 0;
        for (const b of design.beds) if (b.enclosureId === enclosureId) expected++;
        expect(bedsProtectedBy(design, enclosureId)).toBe(expected);
      }),
      { numRuns: 100 },
    );
  });
});
