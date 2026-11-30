// Task 6.6 (landscape-elements): required property tests for fences (Property 4) and keep flags (Property 25).
// Geometry is generated strictly inside, strictly outside or strictly crossing the fence line
// (at least 1 m clear of it), so no case sits on a boundary.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addBed, addStructure, clearPlacements, removeItem } from './operations.js';
import type { Design, Point, StructureType } from './types.js';

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

const lotDesign = (): Design => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Garden',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: rect(0, 0, 100, 100),
  structures: [],
  beds: [],
  plantPlacements: [],
});

type Res = { ok: true; design: Design } | { ok: false; kind: string; message: string };
const FENCE_NAME = 'Pool fence A';
const ITEM_NAME = 'Item B';

/** Fence rectangle plus an item rectangle in one of three relations, all with >= 1 m clearance. */
const scenarioArb = fc
  .record({
    fx: fc.integer({ min: 30, max: 40 }),
    fy: fc.integer({ min: 30, max: 40 }),
    fw: fc.integer({ min: 20, max: 30 }),
    fh: fc.integer({ min: 20, max: 30 }),
    iw: fc.integer({ min: 2, max: 6 }),
    ih: fc.integer({ min: 2, max: 6 }),
    // fractions pick a position within the allowed range
    ax: fc.double({ min: 0, max: 1, noNaN: true }),
    ay: fc.double({ min: 0, max: 1, noNaN: true }),
    relation: fc.constantFrom('inside', 'outside', 'crossing' as const),
    itemKind: fc.constantFrom('shed', 'bed' as const),
  })
  .map((r) => {
    const fence = rect(r.fx, r.fy, r.fx + r.fw, r.fy + r.fh);
    const lerp = (lo: number, hi: number, a: number): number => lo + (hi - lo) * a;
    let item: Point[];
    if (r.relation === 'inside') {
      // 1 m or more from every fence edge.
      const x = lerp(r.fx + 1, r.fx + r.fw - 1 - r.iw, r.ax);
      const y = lerp(r.fy + 1, r.fy + r.fh - 1 - r.ih, r.ay);
      item = rect(x, y, x + r.iw, y + r.ih);
    } else if (r.relation === 'outside') {
      // Entirely left of the fence, 1 m or more clear of it.
      const x = lerp(1, r.fx - 1 - r.iw, r.ax);
      const y = lerp(1, 90, r.ay);
      item = rect(x, y, x + r.iw, y + r.ih);
    } else {
      // Straddles the left fence edge: at least 0.5 m on each side.
      const x = r.fx - r.iw / 2 - 0.5;
      const y = lerp(r.fy + 1, r.fy + r.fh - 1 - r.ih, r.ay);
      item = rect(x, y, x + r.iw + 1, y + r.ih);
    }
    return { fence, item, relation: r.relation, itemKind: r.itemKind };
  });

const addItem = (d: Design, kind: 'shed' | 'bed', polygon: Point[], id: string): Res =>
  kind === 'bed'
    ? (addBed(d, { name: ITEM_NAME, polygon, surface: 'mulch' }, id) as Res)
    : (addStructure(d, { name: ITEM_NAME, type: 'shed' as StructureType, polygon }, id) as Res);

const addFence = (d: Design, polygon: Point[], id: string): Res =>
  addStructure(d, { name: FENCE_NAME, type: 'pool_fence', polygon }, id) as Res;

describe('fence partition and keep flag properties', () => {
  // Feature: landscape-elements, Property 4: Items relative to a pool fence partition into inside, outside and crossing
  it('Property 4: items relative to a pool fence partition into inside, outside and crossing', () => {
    // **Validates: Requirements 2.6, 2.7, 2.8, 2.18, 2.19**
    fc.assert(
      fc.property(scenarioArb, ({ fence, item, relation, itemKind }) => {
        // Direction 1: the fence already exists, then the item is added.
        const withFence = addFence(lotDesign(), fence, 'fence-1');
        if (!withFence.ok) throw new Error(`fence setup failed: ${withFence.message}`);
        const before = structuredClone(withFence.design);
        const added = addItem(withFence.design, itemKind, item, 'item-1');
        if (relation === 'crossing') {
          expect(added.ok).toBe(false);
          if (!added.ok) expect(added.message).toContain(FENCE_NAME);
          expect(withFence.design).toEqual(before);
        } else {
          expect(added.ok).toBe(true);
        }

        // Direction 2: the item already exists, then the fence is added.
        const withItem = addItem(lotDesign(), itemKind, item, 'item-1');
        if (!withItem.ok) throw new Error(`item setup failed: ${withItem.message}`);
        const before2 = structuredClone(withItem.design);
        const fenced = addFence(withItem.design, fence, 'fence-1');
        if (relation === 'crossing') {
          expect(fenced.ok).toBe(false);
          if (!fenced.ok) expect(fenced.message).toContain(ITEM_NAME);
          expect(withItem.design).toEqual(before2);
        } else {
          expect(fenced.ok).toBe(true);
        }
      }),
      { numRuns: 20 },
    );
  });

  // Feature: landscape-elements, Property 25: Keep flag protects items from removal and bulk clearing
  it('Property 25: keep flag protects items from removal and bulk clearing', () => {
    // **Validates: Requirements 9.6, 9.7, 9.8**
    const flags = fc.array(fc.boolean(), { minLength: 3, maxLength: 3 });
    fc.assert(
      fc.property(
        flags, // structures
        flags, // beds
        fc.array(fc.boolean(), { minLength: 2, maxLength: 2 }), // trees
        fc.array(fc.boolean(), { minLength: 6, maxLength: 6 }), // placements, two per bed
        (sKeep, bKeep, tKeep, pKeep) => {
          const withKeep = <T extends object>(o: T, keep: boolean): T => (keep ? { ...o, keep: true } : o);
          const design: Design = {
            ...lotDesign(),
            structures: sKeep.map((k, i) =>
              withKeep(
                { id: `s${i}`, name: `Shed ${i}`, type: 'shed' as const, polygon: rect(i * 10, 0, i * 10 + 4, 4), height: 2.4 },
                k,
              ),
            ),
            beds: bKeep.map((k, i) =>
              withKeep(
                { id: `b${i}`, name: `Bed ${i}`, polygon: rect(i * 10, 20, i * 10 + 8, 28), surface: 'mulch' as const },
                k,
              ),
            ),
            trees: tKeep.map((k, i) =>
              withKeep(
                {
                  id: `t${i}`,
                  name: `Tree ${i}`,
                  position: [i * 10 + 5, 60] as Point,
                  height: 6,
                  spread: 4,
                  kind: 'broadleaf' as const,
                  castsShade: true,
                },
                k,
              ),
            ),
            plantPlacements: pKeep.map((k, i) => {
              const bed = Math.floor(i / 2);
              return withKeep(
                {
                  id: `p${i}`,
                  plantId: 'plant',
                  bedId: `b${bed}`,
                  position: [bed * 10 + 2 + (i % 2) * 4, 24] as Point,
                  spread: 1,
                },
                k,
              );
            }),
          };

          const expectKept = (id: string, needle: string): void => {
            const snapshot = structuredClone(design);
            const r = removeItem(design, id);
            expect(r.ok).toBe(false);
            if (!r.ok) {
              expect(r.kind).toBe('item_kept');
              expect(r.message).toContain(needle);
            }
            expect(design).toEqual(snapshot);
          };

          sKeep.forEach((k, i) => k && expectKept(`s${i}`, `Shed ${i}`));
          tKeep.forEach((k, i) => k && expectKept(`t${i}`, `Tree ${i}`));
          bKeep.forEach((k, i) => k && expectKept(`b${i}`, `Bed ${i}`));
          pKeep.forEach((k, i) => {
            if (!k) return;
            expectKept(`p${i}`, `p${i}`);
            // Removing the containing bed is refused too.
            expectKept(`b${Math.floor(i / 2)}`, `Bed ${Math.floor(i / 2)}`);
          });

          const cleared = clearPlacements(design);
          expect(cleared.ok).toBe(true);
          expect(cleared.design.plantPlacements.map((p) => p.id)).toEqual(
            design.plantPlacements.filter((p) => p.keep === true).map((p) => p.id),
          );
          expect(cleared.design.beds).toEqual(design.beds);
          expect(cleared.design.structures).toEqual(design.structures);
        },
      ),
      { numRuns: 20 },
    );
  });
});
