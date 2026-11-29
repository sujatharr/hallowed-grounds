import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { resolveLabelOverlaps, type PlacedLabel } from './labelFitter';

type Box = PlacedLabel['boxPx'];

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// Distinct areas so "larger" is unambiguous; ids are the indices.
const labelsArb: fc.Arbitrary<PlacedLabel[]> = fc
  .uniqueArray(fc.integer({ min: 1, max: 100000 }), { minLength: 1, maxLength: 12 })
  .chain((areas) =>
    fc
      .array(
        fc.record({
          x: fc.integer({ min: 0, max: 100 }),
          y: fc.integer({ min: 0, max: 100 }),
          width: fc.integer({ min: 1, max: 60 }),
          height: fc.integer({ min: 1, max: 60 }),
        }),
        { minLength: areas.length, maxLength: areas.length },
      )
      .map((boxes) => areas.map((a, i) => ({ id: `l${i}`, itemAreaPx: a, boxPx: boxes[i] }))),
  );

describe('resolveLabelOverlaps properties', () => {
  // Feature: haunted-ui, Property 9: label overlap resolution always keeps the larger item
  // **Validates: Requirements 11.6**
  it('Property 9: label overlap resolution always keeps the larger item', () => {
    fc.assert(
      fc.property(labelsArb, (labels) => {
        const hidden = resolveLabelOverlaps(labels);
        const byId = new Map(labels.map((l) => [l.id, l]));

        // Every hidden id overlaps at least one label with a larger item area.
        for (const id of hidden) {
          const l = byId.get(id)!;
          expect(
            labels.some((o) => o.id !== id && overlaps(o.boxPx, l.boxPx) && o.itemAreaPx > l.itemAreaPx),
          ).toBe(true);
        }

        // The largest item in each overlap cluster is never hidden.
        const seen = new Set<string>();
        for (const start of labels) {
          if (seen.has(start.id)) continue;
          const cluster: PlacedLabel[] = [];
          const stack = [start];
          seen.add(start.id);
          while (stack.length > 0) {
            const cur = stack.pop()!;
            cluster.push(cur);
            for (const o of labels) {
              if (!seen.has(o.id) && overlaps(cur.boxPx, o.boxPx)) {
                seen.add(o.id);
                stack.push(o);
              }
            }
          }
          const largest = cluster.reduce((m, l) => (l.itemAreaPx > m.itemAreaPx ? l : m));
          expect(hidden.has(largest.id)).toBe(false);
        }
      }),
      { numRuns: 100 },
    );
  });
});
