import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { clearPlacements } from './operations.js';
import type { Design, Point } from './types.js';

const coord = fc.integer({ min: 0, max: 100 });
const point = fc.tuple(coord, coord) as fc.Arbitrary<Point>;
const polygon = fc.array(point, { minLength: 3, maxLength: 6 });
const text = fc.string({ minLength: 1, maxLength: 20 });

// Designs with any number of beds, structures and placements (including none).
const designArb: fc.Arbitrary<Design> = fc
  .record({
    id: fc.uuid({ version: 4 }),
    name: text,
    postcode: fc.stringMatching(/^[0-9]{4}$/),
    northAngle: fc.integer({ min: 0, max: 359 }),
    lotBoundary: polygon,
    hasPets: fc.option(fc.boolean(), { nil: undefined }),
    ids: fc.uniqueArray(fc.uuid({ version: 4 }), { minLength: 20, maxLength: 20 }),
    structures: fc.array(
      fc.record({
        name: text,
        type: fc.constantFrom('house', 'shed', 'fence', 'glasshouse' as const),
        polygon,
      }),
      { maxLength: 3 },
    ),
    beds: fc.array(
      fc.record({ name: text, polygon, surface: fc.constantFrom('mulch', 'gravel' as const) }),
      { maxLength: 4 },
    ),
    placements: fc.array(
      fc.record({
        plantId: text,
        bedIndex: fc.nat(100),
        position: point,
        spread: fc.double({ min: 0.01, max: 150, noNaN: true }),
      }),
      { maxLength: 6 },
    ),
  })
  .map((r) => {
    let n = 0;
    const structures = r.structures.map((s) => ({ id: r.ids[n++], ...s }));
    const beds = r.beds.map((b) => ({ id: r.ids[n++], ...b }));
    const plantPlacements =
      beds.length === 0
        ? []
        : r.placements.map((p) => ({
            id: r.ids[n++],
            plantId: p.plantId,
            bedId: beds[p.bedIndex % beds.length].id,
            position: p.position,
            spread: p.spread,
          }));
    const design: Design = {
      id: r.id,
      name: r.name,
      postcode: r.postcode,
      northAngle: r.northAngle,
      lotBoundary: r.lotBoundary,
      structures,
      beds,
      plantPlacements,
    };
    if (r.hasPets !== undefined) design.hasPets = r.hasPets;
    return design;
  });

describe('clearPlacements properties', () => {
  // Feature: haunted-ui, Property 20: clearPlacements removes exactly the plant placements, and is idempotent
  it('Property 20: clearPlacements removes exactly the plant placements, and is idempotent', () => {
    // **Validates: Requirements 20.6, 21.1, 21.2**
    fc.assert(
      fc.property(designArb, (design) => {
        const snapshot = structuredClone(design);
        const result = clearPlacements(design);
        expect(result.ok).toBe(true);
        expect(result.design.plantPlacements).toEqual([]);
        expect(result.design.beds).toEqual(design.beds);
        expect(result.design.structures).toEqual(design.structures);
        expect(result.design).toEqual({ ...design, plantPlacements: [] });
        // input is not mutated
        expect(design).toEqual(snapshot);

        // idempotent: clearing an already-empty design leaves it deep-equal
        const again = clearPlacements(result.design);
        expect(again.ok).toBe(true);
        expect(again.design).toEqual(result.design);
      }),
      { numRuns: 100 },
    );
  });
});
