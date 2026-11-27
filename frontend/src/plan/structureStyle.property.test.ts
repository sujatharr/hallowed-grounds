import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import type { Structure } from '../api/types';
import { DEFAULT_HEIGHTS, resolveHeight } from './structureHeight';
import { structureTooltip } from './structureStyle';

const knownTypes = Object.keys(DEFAULT_HEIGHTS);

const typeArb = fc.oneof(
  fc.constantFrom(...knownTypes),
  fc.string({ minLength: 1, maxLength: 12 }),
);

const structureArb = fc.record(
  {
    id: fc.string({ minLength: 1, maxLength: 8 }),
    name: fc.string({ minLength: 1, maxLength: 20 }),
    type: typeArb,
    polygon: fc.constant([]),
    height: fc.double({ min: 0, max: 30, noNaN: true }),
  },
  { requiredKeys: ['id', 'name', 'type', 'polygon'] },
);

describe('structureStyle properties', () => {
  // Feature: yard-structures-and-enclosures, Property 33: Tooltip text always shows the effective height
  /** **Validates: Requirements 15.9, 14.6, 14.7** */
  it('Property 33: tooltip contains name, type and the effective height followed by " m"', () => {
    fc.assert(
      fc.property(structureArb, (raw) => {
        const s = raw as unknown as Structure;
        const expectedHeight =
          s.height !== undefined
            ? s.height
            : Object.hasOwn(DEFAULT_HEIGHTS, s.type)
              ? DEFAULT_HEIGHTS[s.type]
              : 0;
        expect(resolveHeight(s)).toBe(expectedHeight);

        const text = structureTooltip(s);
        expect(text).toContain(s.name);
        expect(text).toContain(s.type);
        expect(text).toContain(`${expectedHeight} m`);
      }),
      { numRuns: 100 },
    );
  });
});
