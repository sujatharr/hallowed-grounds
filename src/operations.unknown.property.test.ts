import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { removeItem } from './operations.js';
import type { Design, Point } from './types.js';

const coord = fc.integer({ min: 0, max: 100 });
const point = fc.tuple(coord, coord) as fc.Arbitrary<Point>;
const polygon = fc.array(point, { minLength: 3, maxLength: 6 });
const text = fc.string({ minLength: 1, maxLength: 20 });

// Designs with unique IDs for all entities (beds and placements may be empty).
const designArb: fc.Arbitrary<Design> = fc
  .record({
    id: fc.uuid({ version: 4 }),
    name: text,
    postcode: fc.stringMatching(/^[0-9]{4}$/),
    northAngle: fc.integer({ min: 0, max: 359 }),
    lotBoundary: polygon,
    ids: fc.uniqueArray(fc.uuid({ version: 4 }), { minLength: 20, maxLength: 20 }),
    structures: fc.array(
      fc.record({ name: text, type: fc.constantFrom('house', 'shed', 'fence' as const), polygon }),
      { maxLength: 3 },
    ),
    beds: fc.array(
      fc.record({ name: text, polygon, surface: fc.constantFrom('lawn', 'mulch', 'gravel' as const) }),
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
    return {
      id: r.id,
      name: r.name,
      postcode: r.postcode,
      northAngle: r.northAngle,
      lotBoundary: r.lotBoundary,
      structures,
      beds,
      plantPlacements,
    };
  });

function allIds(d: Design): Set<string> {
  return new Set([
    ...d.structures.map((s) => s.id),
    ...d.beds.map((b) => b.id),
    ...d.plantPlacements.map((p) => p.id),
  ]);
}

describe('removeItem unknown id properties', () => {
  it('Feature: hallowed-grounds-mcp-server, Property 14: Unknown item IDs leave the design unchanged', () => {
    // **Validates: Requirements 6.4**
    fc.assert(
      fc.property(
        designArb,
        fc.oneof(fc.uuid({ version: 4 }), fc.string({ maxLength: 40 })),
        (design, candidate) => {
          fc.pre(!allIds(design).has(candidate) && candidate !== design.id);
          const snapshot = structuredClone(design);

          const result = removeItem(design, candidate);

          expect(result.ok).toBe(false);
          if (result.ok) return;
          expect(result.kind).toBe('item_not_found');
          expect(typeof result.message).toBe('string');
          expect(result.message.length).toBeGreaterThan(0);
          expect(design).toEqual(snapshot);
        },
      ),
      { numRuns: 100 },
    );
  });
});
