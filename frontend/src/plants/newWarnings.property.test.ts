import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { newWarnings } from './newWarnings';
import { WARNING_KINDS } from '../api/types';
import type { Warning } from '../api/types';

// Small id pool so previous and next overlap often.
const warningArb: fc.Arbitrary<Warning> = fc.record({
  plantId: fc.constantFrom('p1', 'p2'),
  kind: fc.constantFrom(...WARNING_KINDS),
  message: fc.string({ maxLength: 8 }),
  placementId: fc.constantFrom('a', 'b', 'c', 'd'),
  bedId: fc.constantFrom('bed1', 'bed2'),
});
const listArb = fc.array(warningArb, { maxLength: 15 });

const key = (w: Pick<Warning, 'placementId' | 'kind'>) => JSON.stringify([w.placementId, w.kind]);

describe('newWarnings', () => {
  // Feature: haunted-ui, Property 22: new-warning detection is exactly the set difference by placementId and kind
  // **Validates: Requirements 25.5**
  it('returns exactly the (placementId, kind) pairs of next not in previous, distinct, in next order', () => {
    fc.assert(
      fc.property(listArb, listArb, (previous, next) => {
        const result = newWarnings(previous, next);
        const prevKeys = new Set(previous.map(key));

        // Expected: first occurrence of each pair in next, in order, not in previous.
        const seen = new Set<string>();
        const expected: Warning[] = [];
        for (const w of next) {
          const k = key(w);
          if (prevKeys.has(k) || seen.has(k)) continue;
          seen.add(k);
          expected.push(w);
        }
        expect(result).toEqual(expected);

        // Set equality with the set difference, and no duplicates.
        const resultKeys = result.map(key);
        expect(new Set(resultKeys).size).toBe(resultKeys.length);
        const diff = new Set([...next.map(key)].filter((k) => !prevKeys.has(k)));
        expect(new Set(resultKeys)).toEqual(diff);
      }),
      { numRuns: 100 },
    );
  });
});
