import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { removeItem } from './operations.js';
import type { Bed, Design, PlantPlacement, Point } from './types.js';

const pointArb: fc.Arbitrary<Point> = fc.tuple(
  fc.integer({ min: 0, max: 100 }),
  fc.integer({ min: 0, max: 100 }),
);

// Design with unique-ID beds and placements; every placement references an existing bed.
const designArb = fc
  .record({
    bedCount: fc.integer({ min: 1, max: 6 }),
    placementRefs: fc.array(fc.nat({ max: 5 }), { maxLength: 20 }),
    target: fc.nat({ max: 5 }),
    surface: fc.constantFrom('lawn', 'mulch', 'gravel' as const),
  })
  .map(({ bedCount, placementRefs, target, surface }) => {
    const beds: Bed[] = Array.from({ length: bedCount }, (_, i) => ({
      id: `bed-${i}`,
      name: `Bed ${i}`,
      polygon: [
        [0, 0],
        [1, 0],
        [1, 1],
      ] as Point[],
      surface,
    }));
    const plantPlacements: PlantPlacement[] = placementRefs.map((r, i) => ({
      id: `pl-${i}`,
      plantId: 'plant',
      bedId: `bed-${r % bedCount}`,
      position: [0.5, 0.5],
      spread: 1,
    }));
    const design: Design = {
      id: 'd',
      name: 'D',
      postcode: '0800',
      northAngle: 0,
      lotBoundary: [
        [0, 0],
        [100, 0],
        [100, 100],
      ],
      structures: [],
      beds,
      plantPlacements,
    };
    return { design, targetId: `bed-${target % bedCount}` };
  });

describe('removeItem bed cascade', () => {
  // Feature: hallowed-grounds-mcp-server, Property 12: Removing a bed cascades to its placements
  it('Property 12: removing a bed removes its placements and keeps the others', () => {
    // **Validates: Requirements 6.1, 10.3**
    fc.assert(
      fc.property(designArb, ({ design, targetId }) => {
        const result = removeItem(design, targetId);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const out = result.design;

        expect(out.beds.some((b) => b.id === targetId)).toBe(false);
        expect(out.beds).toEqual(design.beds.filter((b) => b.id !== targetId));
        expect(out.plantPlacements.some((p) => p.bedId === targetId)).toBe(false);
        expect(out.plantPlacements).toEqual(
          design.plantPlacements.filter((p) => p.bedId !== targetId),
        );
      }),
      { numRuns: 100 },
    );
  });

  it('keeps placements in other beds (example)', () => {
    const p = (id: string, bedId: string): PlantPlacement => ({
      id,
      plantId: 'x',
      bedId,
      position: [0, 0],
      spread: 1,
    });
    const bed = (id: string): Bed => ({ id, name: id, polygon: [[0, 0], [1, 0], [1, 1]], surface: 'lawn' });
    const design: Design = {
      id: 'd',
      name: 'D',
      postcode: '0800',
      northAngle: 0,
      lotBoundary: [[0, 0], [10, 0], [10, 10]],
      structures: [],
      beds: [bed('a'), bed('b')],
      plantPlacements: [p('1', 'a'), p('2', 'b')],
    };
    const r = removeItem(design, 'a');
    expect(r.ok && r.design.plantPlacements.map((x) => x.id)).toEqual(['2']);
  });
});
