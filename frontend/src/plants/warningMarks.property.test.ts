import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { placementMark } from './warningMarks';
import { warningToEffect } from './warningToEffect';
import type { WarningKind } from '../api/types';

const kinds: WarningKind[] = ['scorch', 'sulk', 'crowding', 'pet_toxic', 'pet_unlisted', 'possum'];

describe('warningMarks', () => {
  // Feature: haunted-ui, the mark for a placement follows warningToEffect
  // **Validates: Requirements 4.9, 5.1, 5.2, 5.7**
  it('mark follows the Effects of the Warning kinds', () => {
    fc.assert(
      fc.property(fc.array(fc.record({ kind: fc.constantFrom(...kinds) }), { maxLength: 12 }), (ws) => {
        const effects = ws.map((w) => warningToEffect(w.kind));
        const expected = effects.includes('skull') ? 'skull' : effects.includes('bang') ? 'bang' : 'none';
        expect(placementMark(ws)).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });
});
