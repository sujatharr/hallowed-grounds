import { describe, it } from 'vitest';
import fc from 'fast-check';
import { isFreshResponse, type RequestTag } from './requestGuard';

const tagArb: fc.Arbitrary<RequestTag> = fc.record({
  designId: fc.constantFrom('a', 'b', 'design-1', ''),
  sequence: fc.integer({ min: 0, max: 5 }),
});

describe('requestGuard properties', () => {
  // Feature: haunted-ui, Property 11: Design_Id_Guard accepts only on a double match
  // **Validates: Requirements 14.4, 14.6, 22.4, 23.6**
  it('accepts if and only if designId and sequence both match', () => {
    fc.assert(
      fc.property(tagArb, tagArb, (response, latest) => {
        const expected = response.designId === latest.designId && response.sequence === latest.sequence;
        return isFreshResponse(response, latest) === expected;
      }),
      { numRuns: 100 },
    );
  });
});
