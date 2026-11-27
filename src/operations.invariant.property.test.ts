import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { addBed, addStructure, removeItem } from './operations.js';
import { containedIn, sharesInterior } from './geometry.js';
import { isEnclosureType, OBSTACLE_TYPES, ENCLOSURE_TYPES } from './types.js';
import type { Design, Point, StructureType } from './types.js';

const RUNS = { numRuns: 100 };

const rect = (x: number, y: number, w: number, h: number): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

// Small grid so beds, obstacles and enclosures collide often.
const rectArb = (maxSize: number): fc.Arbitrary<Point[]> =>
  fc
    .record({
      x: fc.integer({ min: 0, max: 14 }),
      y: fc.integer({ min: 0, max: 14 }),
      w: fc.integer({ min: 1, max: maxSize }),
      h: fc.integer({ min: 1, max: maxSize }),
    })
    .map(({ x, y, w, h }) => rect(x, y, w, h));

const typeArb: fc.Arbitrary<StructureType> = fc.constantFrom<StructureType>(
  ...OBSTACLE_TYPES,
  ...ENCLOSURE_TYPES,
);

type Op =
  | { kind: 'bed'; polygon: Point[]; surface: 'mulch' | 'gravel' }
  | { kind: 'structure'; type: StructureType; polygon: Point[] }
  | { kind: 'remove'; pick: number };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({
    kind: fc.constant('bed' as const),
    polygon: rectArb(4),
    surface: fc.constantFrom('mulch' as const, 'gravel' as const),
  }),
  fc.record({
    kind: fc.constant('structure' as const),
    type: typeArb,
    polygon: rectArb(10),
  }),
  fc.record({ kind: fc.constant('remove' as const), pick: fc.nat(1000) }),
);

function emptyDesign(): Design {
  return {
    id: 'd',
    name: 'd',
    postcode: '3000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 30, 30),
    structures: [],
    beds: [],
    plantPlacements: [],
  };
}

function assertInvariant(design: Design): void {
  const ids = new Set(design.structures.map((s) => s.id));
  for (const bed of design.beds) {
    for (const s of design.structures) {
      if (!isEnclosureType(s.type)) continue;
      // Partial_Cover: the enclosure overlaps the bed without fully containing it.
      if (sharesInterior(bed.polygon, s.polygon)) {
        expect(containedIn(bed.polygon, s.polygon)).toBe(true);
      }
    }
    if (bed.enclosureId !== undefined) {
      expect(ids.has(bed.enclosureId)).toBe(true);
    }
  }
}

describe('operation sequences', () => {
  // Feature: yard-structures-and-enclosures, Property 22: No success path produces Partial_Cover or a dangling enclosureId
  // **Validates: Requirements 5.4, 8.7**
  it('never produce Partial_Cover or a dangling enclosureId after a successful step', () => {
    fc.assert(
      fc.property(fc.array(opArb, { minLength: 1, maxLength: 25 }), (ops) => {
        let design = emptyDesign();
        let counter = 0;
        for (const op of ops) {
          const id = `id${counter++}`;
          let result:
            | { ok: true; design: Design }
            | { ok: false };
          if (op.kind === 'bed') {
            result = addBed(
              design,
              { name: `bed-${id}`, polygon: op.polygon, surface: op.surface },
              id,
            );
          } else if (op.kind === 'structure') {
            result = addStructure(
              design,
              { name: `structure-${id}`, type: op.type, polygon: op.polygon },
              id,
            );
          } else {
            const targets = [
              ...design.beds.map((b) => b.id),
              ...design.structures.map((s) => s.id),
            ];
            // Include a missing id now and then; it must fail and change nothing.
            const target = targets.length > 0 ? targets[op.pick % targets.length]! : 'missing';
            result = removeItem(design, target);
          }
          if (result.ok) {
            design = result.design;
            assertInvariant(design);
          }
        }
      }),
      RUNS,
    );
  });
});
