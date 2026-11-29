import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { WarningKind } from '../api/types';
import { warningToEffect } from '../plants/warningToEffect';
import { legendEntriesFor } from './legendEntries';

const KINDS: WarningKind[] = ['pet_toxic', 'pet_unlisted', 'scorch', 'sulk', 'possum', 'crowding'];

describe('legendEntriesFor properties', () => {
  // Feature: haunted-ui, Property 4: legend entries are exactly the effects present
  // **Validates: Requirements 7.1, 7.2**
  it('Property 4: legend entries are exactly the effects present', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ kind: fc.constantFrom(...KINDS) }), { maxLength: 20 }),
        (warnings) => {
          const entries = legendEntriesFor(warnings);
          const got = entries.map((e) => e.effect);
          const expected = new Set(warnings.map((w) => warningToEffect(w.kind)));
          expect(new Set(got)).toEqual(expected);
          expect(got.length).toBe(expected.size);
        },
      ),
      { numRuns: 100 },
    );
  });
});
