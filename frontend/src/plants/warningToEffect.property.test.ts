import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { WarningKind } from '../api/types';
import { warningToEffect, type Effect } from './warningToEffect';

const KINDS: WarningKind[] = ['pet_toxic', 'pet_unlisted', 'scorch', 'sulk', 'possum', 'crowding'];
const EFFECTS: Effect[] = ['skull', 'bang', 'wilt', 'ghost', 'eyes'];
const TABLE: Record<WarningKind, Effect> = {
  pet_toxic: 'skull',
  pet_unlisted: 'bang',
  scorch: 'wilt',
  sulk: 'ghost',
  possum: 'eyes',
  crowding: 'bang',
};

describe('warningToEffect properties', () => {
  // Feature: haunted-ui, Property 1: warningToEffect is total, exact, and deterministic
  // **Validates: Requirements 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8**
  it('Property 1: warningToEffect is total, exact, and deterministic', () => {
    fc.assert(
      fc.property(fc.constantFrom(...KINDS), (k) => {
        const a = warningToEffect(k);
        expect(EFFECTS).toContain(a);
        expect(a).toBe(TABLE[k]);
        expect(warningToEffect(k)).toBe(a);
      }),
      { numRuns: 100 },
    );
  });
});
