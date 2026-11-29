import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { newWarnings } from './newWarnings';
import { WARNING_KINDS } from '../api/types';
import type { Warning } from '../api/types';

// Warnings_Panel reopen rule: the panel reopens exactly when newWarnings returns an entry.
const reopens = (previous: readonly Warning[], next: readonly Warning[]) => newWarnings(previous, next).length > 0;

const warningArb: fc.Arbitrary<Warning> = fc.record({
  plantId: fc.constantFrom('p1', 'p2'),
  kind: fc.constantFrom(...WARNING_KINDS),
  message: fc.string({ maxLength: 8 }),
  placementId: fc.constantFrom('a', 'b', 'c', 'd'),
  bedId: fc.constantFrom('bed1', 'bed2'),
});
const listArb = fc.array(warningArb, { maxLength: 12 });
const key = (w: Pick<Warning, 'placementId' | 'kind'>) => JSON.stringify([w.placementId, w.kind]);

describe('Warnings reopen rule', () => {
  // Feature: plan-visuals, Property 7: Warnings reopen depends only on new (placementId, kind) pairs
  // **Validates: Requirements 12.12, 14.4, 14.5**
  it('reopens iff next has a pair absent from previous, whatever the order, count or message', () => {
    fc.assert(
      fc.property(
        listArb,
        listArb,
        fc.array(fc.nat({ max: 20 }), { maxLength: 10 }),
        fc.string({ maxLength: 6 }),
        (previous, next, picks, otherMessage) => {
          const prevKeys = new Set(previous.map(key));
          const expected = next.some((w) => !prevKeys.has(key(w)));
          expect(reopens(previous, next)).toBe(expected);

          // Same warnings in a different order: same decision.
          expect(reopens(previous, [...next].reverse())).toBe(expected);

          // Different messages only: same decision.
          expect(reopens(previous, next.map((w) => ({ ...w, message: otherMessage })))).toBe(expected);

          // A higher count from repeated pairs only: same decision.
          const repeated = picks.length > 0 && next.length > 0 ? picks.map((i) => next[i % next.length]) : [];
          expect(reopens(previous, [...next, ...repeated])).toBe(expected);

          // A lower count never creates a new pair.
          expect(reopens(previous, next.slice(0, Math.floor(next.length / 2)))).toBe(
            next.slice(0, Math.floor(next.length / 2)).some((w) => !prevKeys.has(key(w))),
          );

          // Identical warnings never reopen; one unseen pair always does.
          expect(reopens(previous, previous)).toBe(false);
          expect(reopens(previous, [...previous, { ...warningArbSample, placementId: 'fresh' }])).toBe(true);
        },
      ),
      { numRuns: 20 },
    );
  });
});

const warningArbSample: Warning = {
  plantId: 'p1',
  kind: 'scorch',
  message: 'm',
  placementId: 'x',
  bedId: 'bed1',
};
