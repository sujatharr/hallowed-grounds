import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { addStructure, removeItem } from './operations.js';
import { withDerivedEnclosureIds } from './deriveEnclosures.js';
import { ENCLOSURE_TYPES, OBSTACLE_TYPES } from './types.js';
import type { Bed, Design, PlantPlacement, Point, Structure } from './types.js';

const square = (x: number, y: number, size: number): Point[] => [
  [x, y],
  [x + size, y],
  [x + size, y + size],
  [x, y + size],
];

// Layout (lot is 100 x 100), every region disjoint:
//   row y 0..10   : enclosure slots (x = 15 * i, size 10)
//   row y 20..25  : beds inside the enclosure slots (x = 15 * i + 2, size 5), optional per slot
//   row y 30..35  : free beds, outside every enclosure
//   row y 40..50  : existing obstacles (x = 15 * i, size 10)
//   row y 60..70  : slot for the obstacle added by Property 23
// Enclosure beds are placed at y 2..7 inside their enclosure instead (see below).
const designArb = fc
  .record({
    enclosureTypes: fc.array(fc.constantFrom(...ENCLOSURE_TYPES), { minLength: 1, maxLength: 5 }),
    bedsPerEnclosure: fc.array(fc.integer({ min: 0, max: 1 }), { minLength: 5, maxLength: 5 }),
    freeBeds: fc.integer({ min: 0, max: 5 }),
    obstacleTypes: fc.array(fc.constantFrom(...OBSTACLE_TYPES), { maxLength: 5 }),
    placementRefs: fc.array(fc.nat({ max: 20 }), { maxLength: 12 }),
    newObstacleType: fc.constantFrom(...OBSTACLE_TYPES),
    newObstacleSlot: fc.integer({ min: 0, max: 5 }),
    surface: fc.constantFrom('mulch' as const, 'gravel' as const),
  })
  .map((r) => {
    const structures: Structure[] = [
      ...r.enclosureTypes.map((type, i) => ({
        id: `enc-${i}`,
        name: `Enclosure ${i}`,
        type,
        polygon: square(15 * i, 0, 10),
        height: 2,
      })),
      ...r.obstacleTypes.map((type, i) => ({
        id: `obs-${i}`,
        name: `Obstacle ${i}`,
        type,
        polygon: square(15 * i, 40, 10),
        height: 2,
      })),
    ];
    const beds: Bed[] = [];
    r.enclosureTypes.forEach((_, i) => {
      if (r.bedsPerEnclosure[i] === 1) {
        beds.push({
          id: `bed-in-${i}`,
          name: `Inner bed ${i}`,
          polygon: square(15 * i + 2, 2, 5),
          surface: r.surface,
        });
      }
    });
    for (let i = 0; i < r.freeBeds; i++) {
      beds.push({
        id: `bed-free-${i}`,
        name: `Free bed ${i}`,
        polygon: square(15 * i + 2, 30, 5),
        surface: r.surface,
      });
    }
    const plantPlacements: PlantPlacement[] = beds.length
      ? r.placementRefs.map((ref, i) => ({
          id: `pl-${i}`,
          plantId: 'plant',
          bedId: beds[ref % beds.length].id,
          position: [0, 0] as Point,
          spread: 1,
        }))
      : [];
    const design = withDerivedEnclosureIds({
      id: 'd',
      name: 'D',
      postcode: '0800',
      northAngle: 0,
      lotBoundary: [
        [0, 0],
        [100, 0],
        [100, 100],
        [0, 100],
      ],
      structures,
      beds,
      plantPlacements,
    });
    return {
      design,
      newObstacleType: r.newObstacleType,
      newObstaclePolygon: square(15 * r.newObstacleSlot, 60, 10),
    };
  });

describe('structure removal and Obstacle addition', () => {
  // Feature: yard-structures-and-enclosures, Property 23: Adding an Obstacle never changes any Bed's enclosureId
  it('Property 23: adding an Obstacle never changes any Bed enclosureId', () => {
    // **Validates: Requirements 5.7**
    fc.assert(
      fc.property(designArb, ({ design, newObstacleType, newObstaclePolygon }) => {
        const result = addStructure(
          design,
          { name: 'New obstacle', type: newObstacleType, polygon: newObstaclePolygon },
          'new-id',
        );
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.design.beds.map((b) => b.enclosureId)).toEqual(
          design.beds.map((b) => b.enclosureId),
        );
        expect(result.design.beds).toEqual(design.beds);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: yard-structures-and-enclosures, Property 24: Removing an Obstacle never changes any Bed
  it('Property 24: removing an Obstacle never changes any Bed', () => {
    // **Validates: Requirements 6.1**
    const arb = designArb.filter(({ design }) =>
      design.structures.some((s) => s.id.startsWith('obs-')),
    );
    fc.assert(
      fc.property(arb, fc.nat(), ({ design }, pick) => {
        const obstacles = design.structures.filter((s) => s.id.startsWith('obs-'));
        const target = obstacles[pick % obstacles.length];
        const result = removeItem(design, target.id);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.design.beds).toEqual(design.beds);
        expect(result.design.structures.some((s) => s.id === target.id)).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: yard-structures-and-enclosures, Property 25: Removing an Enclosure unsets enclosureId on exactly its Beds and changes nothing else
  it('Property 25: removing an Enclosure unsets enclosureId on exactly its Beds and changes nothing else', () => {
    // **Validates: Requirements 6.2, 8.8**
    fc.assert(
      fc.property(designArb, fc.nat(), ({ design }, pick) => {
        const enclosures = design.structures.filter((s) => s.id.startsWith('enc-'));
        const target = enclosures[pick % enclosures.length];
        const result = removeItem(design, target.id);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const out = result.design;

        expect(out.structures.some((s) => s.id === target.id)).toBe(false);
        expect(out.structures).toEqual(design.structures.filter((s) => s.id !== target.id));
        expect(out.plantPlacements).toEqual(design.plantPlacements);
        expect(out.beds.length).toBe(design.beds.length);
        design.beds.forEach((before, i) => {
          const after = out.beds[i];
          if (before.enclosureId === target.id) {
            const { enclosureId: _removed, ...rest } = before;
            expect(after).toEqual(rest);
            expect('enclosureId' in after).toBe(false);
          } else {
            expect(after).toEqual(before);
          }
        });
        expect({ ...out, beds: [], structures: [] }).toEqual({
          ...design,
          beds: [],
          structures: [],
        });
      }),
      { numRuns: 100 },
    );
  });
});
