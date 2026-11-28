import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { placementMark } from './warningMarks';
import type { WarningKind } from '../api/types';

const kinds: WarningKind[] = ['scorch', 'sulk', 'crowding', 'pet_toxic', 'pet_unlisted', 'possum'];

describe('warningMarks', () => {
  // Feature: plants-and-sun, Property 58: The mark for a placement follows its Warning kinds
  // **Validates: Requirements 23.1, 23.2, 23.3, 23.7**
  it('Property 58: mark follows Warning kinds', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ kind: fc.constantFrom(...kinds) }), { maxLength: 12 }), (ws) => {
        const expected =
          ws.length === 0 ? 'none' : ws.some((w) => w.kind === 'pet_toxic') ? 'skull' : 'bang';
        expect(placementMark(ws)).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });
});
