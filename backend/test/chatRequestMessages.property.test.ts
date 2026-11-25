import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { validateChatRequest } from '../src/validation/chatRequest.js';

// Feature: groundskeeper-backend, Property 14: messages length and type validation
// **Validates: Requirements 6.3**

const designIdArb = fc.string({ minLength: 1, maxLength: 50 });
const userMessage = { role: 'user', content: 'hello' };
const assistantMessage = { role: 'assistant', content: 'hi' };

const nonArray = fc.oneof(
  fc.constant(null),
  fc.boolean(),
  fc.integer(),
  fc.string(),
  fc.dictionary(fc.string({ maxLength: 5 }), fc.integer(), { maxKeys: 3 }),
);
const tooLong = fc
  .integer({ min: 101, max: 150 })
  .map((n) => Array.from({ length: n }, () => userMessage));
const badMessages = fc.oneof(nonArray, fc.constant([]), tooLong);

// 1..100 messages, arbitrary roles for all but the last, which is always user.
const validMessages = fc
  .tuple(
    fc.array(fc.constantFrom(userMessage, assistantMessage), { minLength: 0, maxLength: 99 }),
    fc.constant(userMessage),
  )
  .map(([head, last]) => [...head, last]);

describe('Feature: groundskeeper-backend, Property 14: messages length and type validation', () => {
  it('rejects non-array, empty, or over-long messages with an error naming messages', () => {
    fc.assert(
      fc.property(designIdArb, badMessages, (designId, messages) => {
        const result = validateChatRequest({ designId, messages });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toContain('messages');
      }),
      { numRuns: 100 },
    );
  });

  it('rejects a body with messages missing', () => {
    fc.assert(
      fc.property(designIdArb, (designId) => {
        const result = validateChatRequest({ designId });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toContain('messages');
      }),
      { numRuns: 100 },
    );
  });

  it('does not reject 1 to 100 valid messages ending in a user message', () => {
    fc.assert(
      fc.property(designIdArb, validMessages, (designId, messages) => {
        const result = validateChatRequest({ designId, messages });
        expect(result.ok).toBe(true);
        if (result.ok) expect(result.value.messages).toHaveLength(messages.length);
      }),
      { numRuns: 100 },
    );
  });
});
