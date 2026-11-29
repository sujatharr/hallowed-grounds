// Bug condition exploration (plan-visuals-polish task 1). Fails on unfixed code: groupWarnings.ts does not exist.
// Validates: Requirements 1.9, 2.9, 3.12
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { groupWarnings } from './groupWarnings';
import { WARNING_KINDS, type Warning } from '../api/types';

const warningArb: fc.Arbitrary<Warning> = fc.record({
  plantId: fc.constantFrom('a', 'b', 'a|b'),
  bedId: fc.constantFrom('x', 'y'),
  kind: fc.constantFrom(...WARNING_KINDS),
  message: fc.string({ maxLength: 5 }),
  placementId: fc.constantFrom('p1', 'p2', 'p3'),
});
const key = (x: Warning) => JSON.stringify([x.plantId, x.bedId, x.kind]);

describe('groupWarnings properties', () => {
  it('partitions the input, keeps first-occurrence order and counts exactly', () => {
    fc.assert(
      fc.property(fc.array(warningArb, { maxLength: 30 }), (input) => {
        const before = JSON.stringify(input);
        const groups = groupWarnings(input);
        expect(JSON.stringify(input)).toBe(before);
        expect(groups.reduce((n, g) => n + g.count, 0)).toBe(input.length);
        const keys = groups.map((g) => key(g.first));
        expect(new Set(keys).size).toBe(keys.length);
        let lastIndex = -1;
        for (const g of groups) {
          const k = key(g.first);
          expect(g.count).toBe(input.filter((x) => key(x) === k).length);
          const firstIndex = input.findIndex((x) => key(x) === k);
          expect(input[firstIndex]).toBe(g.first);
          expect(firstIndex).toBeGreaterThan(lastIndex);
          lastIndex = firstIndex;
        }
        expect(groupWarnings(input)).toEqual(groups);
      }),
      { numRuns: 100 },
    );
  });
});
