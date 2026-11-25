import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { validateChatRequest } from '../src/validation/chatRequest.js';

// Feature: groundskeeper-backend, Property 13: designId validation rejects every non-identifying value
// **Validates: Requirements 6.2**

const validMessages = [{ role: 'user', content: 'hello' }];

/** Values that are not a string (including JSON-representable and non-JSON values). */
const nonString = fc.oneof(
  fc.constant(null),
  fc.boolean(),
  fc.integer(),
  fc.double({ noNaN: false }),
  fc.array(fc.string(), { maxLength: 3 }),
  fc.dictionary(fc.string(), fc.string(), { maxKeys: 3 }),
);

type Variant = { kind: 'missing' } | { kind: 'present'; value: unknown };

const nonIdentifying: fc.Arbitrary<Variant> = fc.oneof(
  fc.constant<Variant>({ kind: 'missing' }),
  fc.constant<Variant>({ kind: 'present', value: undefined }),
  fc.constant<Variant>({ kind: 'present', value: '' }),
  nonString.map<Variant>((value) => ({ kind: 'present', value })),
);

describe('Property 13: designId validation rejects every non-identifying value', () => {
  it('fails with an error naming designId', () => {
    fc.assert(
      fc.property(nonIdentifying, (variant) => {
        const body: Record<string, unknown> = { messages: validMessages };
        if (variant.kind === 'present') body.designId = variant.value;
        const result = validateChatRequest(body);
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toContain('designId');
      }),
      { numRuns: 100 },
    );
  });
});
