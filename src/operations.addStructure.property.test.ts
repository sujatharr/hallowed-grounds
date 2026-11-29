import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addStructure } from './operations.js';
import { ENCLOSURE_TYPES, OBSTACLE_TYPES } from './types.js';
import type { Bed, Design, EnclosureType, ObstacleType, Point, Structure, StructureType } from './types.js';

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

const NEW_ID = '44444444-4444-4444-8444-444444444444';
const BED_ID = '33333333-3333-4333-8333-333333333333';
const STRUCT_ID = '55555555-5555-4555-8555-555555555555';

const obstacleArb = fc.constantFrom<ObstacleType>(...OBSTACLE_TYPES);
const nonPathObstacleArb = fc.constantFrom<ObstacleType>(...OBSTACLE_TYPES.filter((t) => t !== 'path'));
const enclosureArb = fc.constantFrom<EnclosureType>(...ENCLOSURE_TYPES);
const anyTypeArb = fc.constantFrom<StructureType>(...OBSTACLE_TYPES, ...ENCLOSURE_TYPES);
// Short lowercase names: never truncated in messages, never equal to "new" or "dup" by accident.
const nameArb = fc.stringMatching(/^[a-z]{1,20}$/).map((s) => `n-${s}`);

function baseDesign(extra: { beds?: Bed[]; structures?: Structure[] } = {}): Design {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Yard',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 40, 40),
    structures: extra.structures ?? [],
    beds: extra.beds ?? [],
    plantPlacements: [],
  };
}

const bedAt = (name: string, polygon: Point[]): Bed => ({ id: BED_ID, name, polygon, surface: 'mulch' });
const structAt = (name: string, type: StructureType, polygon: Point[]): Structure => ({
  id: STRUCT_ID,
  name,
  type,
  polygon,
});

// An existing rectangle kept at least 6 m from every lot edge.
const existingArb = fc.record({
  ex: fc.integer({ min: 6, max: 20 }),
  ey: fc.integer({ min: 6, max: 20 }),
  ew: fc.integer({ min: 2, max: 8 }),
  eh: fc.integer({ min: 2, max: 8 }),
});
type Existing = { ex: number; ey: number; ew: number; eh: number };
const existingRect = (e: Existing): Point[] => rect(e.ex, e.ey, e.ex + e.ew, e.ey + e.eh);

// A candidate size plus fractions that place it with positive-area overlap on `e`.
const overlapArb = fc.record({
  w: fc.integer({ min: 1, max: 5 }),
  h: fc.integer({ min: 1, max: 5 }),
  fx: fc.integer({ min: 0, max: 100 }),
  fy: fc.integer({ min: 0, max: 100 }),
});
function overlapRect(e: Existing, o: { w: number; h: number; fx: number; fy: number }): Point[] {
  // x ranges over [ex - w + 1, ex + ew - 1]: at least 1 m of overlap on each axis.
  const x = e.ex - o.w + 1 + Math.round((o.fx / 100) * (e.ew + o.w - 2));
  const y = e.ey - o.h + 1 + Math.round((o.fy / 100) * (e.eh + o.h - 2));
  return rect(x, y, x + o.w, y + o.h);
}

describe('addStructure placement rule property tests', () => {
  it('// Feature: yard-structures-and-enclosures, Property 6: Lot containment is enforced for every structure type', () => {
    // **Validates: Requirements 3.1**
    fc.assert(
      fc.property(
        anyTypeArb,
        fc.integer({ min: -10, max: 50 }),
        fc.integer({ min: -10, max: 50 }),
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 1, max: 10 }),
        (type, x, y, w, h) => {
          fc.pre(x < 0 || y < 0 || x + w > 40 || y + h > 40);
          const d = baseDesign();
          const r = addStructure(d, { name: 'cand', type, polygon: rect(x, y, x + w, y + h) }, NEW_ID);
          expect(r.ok).toBe(false);
          if (r.ok) return;
          expect(r.kind).toBe('outside_lot');
          expect(r.message).toMatch(/lot edge \d+/);
          expect(r.message).toMatch(/\d+\.\d{2} m/);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('// Feature: yard-structures-and-enclosures, Property 7: Duplicate structure names are always rejected', () => {
    // **Validates: Requirements 3.2**
    fc.assert(
      fc.property(nameArb, anyTypeArb, anyTypeArb, (name, existingType, type) => {
        const d = baseDesign({ structures: [structAt(name, existingType, rect(1, 1, 5, 5))] });
        const r = addStructure(d, { name, type, polygon: rect(20, 20, 25, 25) }, NEW_ID);
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.kind).toBe('duplicate_name');
      }),
      { numRuns: 100 },
    );
  });

  it('// Feature: yard-structures-and-enclosures, Property 8: Obstacle–Bed interior overlap is always rejected', () => {
    // **Validates: Requirements 3.3**
    fc.assert(
      fc.property(existingArb, overlapArb, nameArb, nonPathObstacleArb, (e, o, bedName, type) => {
        const d = baseDesign({ beds: [bedAt(bedName, existingRect(e))] });
        const r = addStructure(d, { name: 'cand', type, polygon: overlapRect(e, o) }, NEW_ID);
        expect(r.ok).toBe(false);
        if (r.ok) return;
        expect(r.kind).toBe('bed_overlap');
        expect(r.message).toContain(`"${bedName}"`);
      }),
      { numRuns: 100 },
    );
  });

  it('// Feature: yard-structures-and-enclosures, Property 9: Obstacle–Obstacle interior overlap is always rejected', () => {
    // **Validates: Requirements 3.4**
    fc.assert(
      fc.property(existingArb, overlapArb, nameArb, obstacleArb, nonPathObstacleArb, (e, o, sName, existingType, type) => {
        const d = baseDesign({ structures: [structAt(sName, existingType, existingRect(e))] });
        const r = addStructure(d, { name: 'cand', type, polygon: overlapRect(e, o) }, NEW_ID);
        expect(r.ok).toBe(false);
        if (r.ok) return;
        expect(r.kind).toBe('structure_overlap');
        expect(r.message).toContain(`"${sName}"`);
      }),
      { numRuns: 100 },
    );
  });

  describe('// Feature: yard-structures-and-enclosures, Property 10: Path–Enclosure overlap is accepted; other Obstacle–Enclosure overlap is always rejected', () => {
    // **Validates: Requirements 3.5, 3.6, 3.7**
    it('Obstacle candidate over an existing Enclosure', () => {
      fc.assert(
        fc.property(existingArb, overlapArb, nameArb, enclosureArb, nonPathObstacleArb, (e, o, eName, encType, type) => {
          const d = baseDesign({ structures: [structAt(eName, encType, existingRect(e))] });
          const polygon = overlapRect(e, o);

          const okPath = addStructure(d, { name: 'cand', type: 'path', polygon }, NEW_ID);
          expect(okPath.ok).toBe(true);

          const bad = addStructure(d, { name: 'cand', type, polygon }, NEW_ID);
          expect(bad.ok).toBe(false);
          if (bad.ok) return;
          expect(bad.kind).toBe('structure_overlap');
          expect(bad.message).toContain(`"${eName}"`);
        }),
        { numRuns: 100 },
      );
    });

    it('Enclosure candidate over an existing Obstacle', () => {
      fc.assert(
        fc.property(existingArb, overlapArb, nameArb, enclosureArb, nonPathObstacleArb, (e, o, oName, encType, obsType) => {
          const polygon = overlapRect(e, o);

          const overPath = baseDesign({ structures: [structAt(oName, 'path', existingRect(e))] });
          expect(addStructure(overPath, { name: 'cand', type: encType, polygon }, NEW_ID).ok).toBe(true);

          const overOther = baseDesign({ structures: [structAt(oName, obsType, existingRect(e))] });
          const bad = addStructure(overOther, { name: 'cand', type: encType, polygon }, NEW_ID);
          expect(bad.ok).toBe(false);
          if (bad.ok) return;
          expect(bad.kind).toBe('structure_overlap');
          expect(bad.message).toContain(`"${oName}"`);
        }),
        { numRuns: 100 },
      );
    });
  });

  it('// Feature: yard-structures-and-enclosures, Property 11: Enclosure–Enclosure interior overlap is always rejected', () => {
    // **Validates: Requirements 3.8**
    fc.assert(
      fc.property(existingArb, overlapArb, nameArb, enclosureArb, enclosureArb, (e, o, eName, existingType, type) => {
        const d = baseDesign({ structures: [structAt(eName, existingType, existingRect(e))] });
        const r = addStructure(d, { name: 'cand', type, polygon: overlapRect(e, o) }, NEW_ID);
        expect(r.ok).toBe(false);
        if (r.ok) return;
        expect(r.kind).toBe('structure_overlap');
        expect(r.message).toContain(`"${eName}"`);
      }),
      { numRuns: 100 },
    );
  });

  describe('// Feature: yard-structures-and-enclosures, Property 12: An Enclosure fully containing a Bed is accepted; one that only partly covers it is always rejected', () => {
    // **Validates: Requirements 3.9, 3.10**
    it('full containment is accepted and sets the Bed enclosureId', () => {
      fc.assert(
        fc.property(
          existingArb,
          fc.record({
            l: fc.integer({ min: 0, max: 4 }),
            r: fc.integer({ min: 0, max: 4 }),
            b: fc.integer({ min: 0, max: 4 }),
            t: fc.integer({ min: 0, max: 4 }),
          }),
          nameArb,
          enclosureArb,
          (e, m, bedName, type) => {
            const d = baseDesign({ beds: [bedAt(bedName, existingRect(e))] });
            const polygon = rect(e.ex - m.l, e.ey - m.b, e.ex + e.ew + m.r, e.ey + e.eh + m.t);
            const r = addStructure(d, { name: 'cand', type, polygon }, NEW_ID);
            expect(r.ok).toBe(true);
            if (r.ok) expect(r.design.beds[0].enclosureId).toBe(NEW_ID);
          },
        ),
        { numRuns: 100 },
      );
    });

    it('partial cover is rejected naming the Bed', () => {
      fc.assert(
        fc.property(
          existingArb,
          fc.integer({ min: 1, max: 1 }),
          fc.integer({ min: 1, max: 3 }),
          fc.constantFrom('left', 'right', 'bottom', 'top'),
          nameArb,
          enclosureArb,
          (e, cut, extra, side, bedName, type) => {
            // Cut 1 m (less than the bed's width/height of at least 2) off one side of the bed.
            const x1 = side === 'left' ? e.ex + cut : e.ex - extra;
            const x2 = side === 'right' ? e.ex + e.ew - cut : e.ex + e.ew + extra;
            const y1 = side === 'bottom' ? e.ey + cut : e.ey - extra;
            const y2 = side === 'top' ? e.ey + e.eh - cut : e.ey + e.eh + extra;
            const d = baseDesign({ beds: [bedAt(bedName, existingRect(e))] });
            const r = addStructure(d, { name: 'cand', type, polygon: rect(x1, y1, x2, y2) }, NEW_ID);
            expect(r.ok).toBe(false);
            if (r.ok) return;
            expect(r.kind).toBe('bed_partial_cover');
            expect(r.message).toContain(`"${bedName}"`);
            expect(r.message).toContain('fully cover the bed or not touch its interior');
          },
        ),
        { numRuns: 100 },
      );
    });
  });

  it('// Feature: yard-structures-and-enclosures, Property 13: Edge-or-point-only touching is always accepted', () => {
    // **Validates: Requirements 3.11**
    fc.assert(
      fc.property(
        existingArb,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.constantFrom('left', 'right', 'top', 'bottom', 'corner'),
        fc.integer({ min: -4, max: 8 }),
        fc.constantFrom('bed', 'structure'),
        anyTypeArb,
        anyTypeArb,
        nameArb,
        (e, w, h, side, shift, existingKind, existingType, type, name) => {
          let x: number;
          let y: number;
          const sy = Math.max(-h + 1, Math.min(shift, e.eh - 1));
          const sx = Math.max(-w + 1, Math.min(shift, e.ew - 1));
          switch (side) {
            case 'left':
              x = e.ex - w;
              y = e.ey + sy;
              break;
            case 'right':
              x = e.ex + e.ew;
              y = e.ey + sy;
              break;
            case 'bottom':
              y = e.ey - h;
              x = e.ex + sx;
              break;
            case 'top':
              y = e.ey + e.eh;
              x = e.ex + sx;
              break;
            default:
              x = e.ex + e.ew;
              y = e.ey + e.eh;
          }
          const d =
            existingKind === 'bed'
              ? baseDesign({ beds: [bedAt('existing-bed', existingRect(e))] })
              : baseDesign({ structures: [structAt('existing-struct', existingType, existingRect(e))] });
          const r = addStructure(d, { name, type, polygon: rect(x, y, x + w, y + h) }, NEW_ID);
          expect(r.ok).toBe(true);
          if (r.ok) expect(r.design.structures).toHaveLength(d.structures.length + 1);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('// Feature: yard-structures-and-enclosures, Property 15: Rejections report the first rule violated in the fixed priority order', () => {
    // **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.13, 8.9, 8.10**
    // Bed at [10,14]x[10,14]; obstacle "dup" at [20,24]x[10,14]. The candidate's x range picks which
    // of them it overlaps, its y2 picks whether it leaves the lot, and its name picks the duplicate.
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        nonPathObstacleArb,
        fc.integer({ min: 0, max: 1 }),
        (outside, dup, bedOverlap, structOverlap, type, jitter) => {
          fc.pre([outside, dup, bedOverlap, structOverlap].filter(Boolean).length >= 2);
          let x1: number;
          let x2: number;
          if (bedOverlap && structOverlap) [x1, x2] = [12 - jitter, 22 + jitter];
          else if (bedOverlap) [x1, x2] = [8, 13 + jitter];
          else if (structOverlap) [x1, x2] = [21 - jitter, 28];
          else [x1, x2] = [16, 18];
          const y2 = outside ? 45 + jitter : 13;
          const d = baseDesign({
            beds: [bedAt('bed', rect(10, 10, 14, 14))],
            structures: [structAt('dup', 'shed', rect(20, 10, 24, 14))],
          });
          const r = addStructure(d, { name: dup ? 'dup' : 'new', type, polygon: rect(x1, 11, x2, y2) }, NEW_ID);
          expect(r.ok).toBe(false);
          if (r.ok) return;
          const expected = outside
            ? 'outside_lot'
            : dup
              ? 'duplicate_name'
              : bedOverlap
                ? 'bed_overlap'
                : 'structure_overlap';
          expect(r.kind).toBe(expected);
        },
      ),
      { numRuns: 100 },
    );
  });
});
