import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { plantFillFor } from './plantFill';
import type { WarningKind } from '../api/types';

const kinds: WarningKind[] = ['scorch', 'sulk', 'crowding', 'pet_toxic', 'pet_unlisted', 'possum'];

describe('plantFillFor', () => {
  // Feature: haunted-ui, Property 2: Plant_Fill priority
  // **Validates: Requirements 5.3, 5.4, 5.6, 5.10**
  it('Property 2: scorch beats sulk beats normal, for any count and order', () => {
    fc.assert(
      fc.property(fc.array(fc.constantFrom(...kinds), { minLength: 1, maxLength: 20 }), (list) => {
        const result = plantFillFor(list);
        const expected = list.includes('scorch') ? 'brown' : list.includes('sulk') ? 'ghost' : 'normal';
        expect(result).toBe(expected);
        expect(['brown', 'ghost', 'normal']).toContain(result);
      }),
      { numRuns: 100 },
    );
  });
});
