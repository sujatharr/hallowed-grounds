import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { changedDesign } from './designChangeDetection';
import type { ToolCallRecord } from '../api/types';

const NAMES = ['create_design', 'add_bed', 'add_structure', 'place_plant', 'remove_item', 'set_pets'];

const nameArb = fc.oneof(
  fc.constantFrom(...NAMES, 'get_design', 'list_designs', 'check_design', ''),
  fc.string(),
);

const recordArb: fc.Arbitrary<ToolCallRecord> = fc.record({
  name: nameArb,
  arguments: fc.constant({} as Record<string, unknown>),
  status: fc.constantFrom('ok' as const, 'error' as const),
});

describe('changedDesign properties', () => {
  // Feature: haunted-ui, Property 21: design-changing tool detection matches the literal definition
  /** **Validates: Requirements 23.7** */
  it('is true iff some record is ok and has a design-changing name', () => {
    fc.assert(
      fc.property(fc.array(recordArb), (calls) => {
        const expected = calls.some((c) => c.status === 'ok' && NAMES.includes(c.name));
        expect(changedDesign(calls)).toBe(expected);
      }),
      { numRuns: 100 },
    );
  });
});
