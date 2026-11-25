import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { MAX_CONTENT_LENGTH, validateChatRequest } from '../src/validation/chatRequest.js';

// Feature: groundskeeper-backend, Property 15: The first invalid Message is identified by index
// **Validates: Requirements 6.4**

const validMessage = fc.record({
  role: fc.constantFrom('user', 'assistant'),
  content: fc.string({ minLength: 1, maxLength: 50 }),
});

const validRole = fc.constantFrom('user', 'assistant');

const invalidMessage: fc.Arbitrary<unknown> = fc.oneof(
  // not an object
  fc.oneof(
    fc.constant(null),
    fc.boolean(),
    fc.integer(),
    fc.string(),
    fc.array(fc.string(), { maxLength: 3 }),
  ),
  // bad role
  fc.record({
    role: fc.oneof(
      fc.string().filter((s) => s !== 'user' && s !== 'assistant'),
      fc.integer(),
      fc.constant(null),
    ),
    content: fc.string({ minLength: 1, maxLength: 50 }),
  }),
  // missing role
  fc.record({ content: fc.string({ minLength: 1, maxLength: 50 }) }),
  // empty content
  fc.record({ role: validRole, content: fc.constant('') }),
  // too-long content
  fc.record({ role: validRole, content: fc.constant('x'.repeat(MAX_CONTENT_LENGTH + 1)) }),
  // non-string content
  fc.record({
    role: validRole,
    content: fc.oneof(fc.integer(), fc.constant(null), fc.array(fc.string(), { maxLength: 2 })),
  }),
);

/** 1 to 100 valid messages with a non-empty, strictly increasing set of invalid positions. */
const scenario = fc
  .integer({ min: 1, max: 100 })
  .chain((n) =>
    fc.record({
      valid: fc.array(validMessage, { minLength: n, maxLength: n }),
      indices: fc.uniqueArray(fc.integer({ min: 0, max: n - 1 }), { minLength: 1, maxLength: Math.min(n, 3) }),
      invalids: fc.array(invalidMessage, { minLength: 3, maxLength: 3 }),
    }),
  );

describe('Property 15: The first invalid Message is identified by index', () => {
  it('names the lowest invalid index', () => {
    fc.assert(
      fc.property(scenario, ({ valid, indices, invalids }) => {
        const messages: unknown[] = [...valid];
        indices.forEach((idx, k) => {
          messages[idx] = invalids[k];
        });
        const lowest = Math.min(...indices);

        const result = validateChatRequest({ designId: 'design-1', messages });

        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toContain(`messages[${lowest}]`);
      }),
      { numRuns: 100 },
    );
  });
});
