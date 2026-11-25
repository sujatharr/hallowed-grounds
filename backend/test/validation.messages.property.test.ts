import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { validateChatRequest } from '../src/validation/chatRequest.js';

// Feature: groundskeeper-backend, Property 14: `messages` length and type validation
// **Validates: Requirements 6.3**

const userMessage = { role: 'user', content: 'hello' };

const nonArray = fc.oneof(
  fc.constant(null),
  fc.boolean(),
  fc.integer(),
  fc.string(),
  fc.dictionary(fc.string({ maxLength: 5 }), fc.integer(), { maxKeys: 3 }),
);

const tooLongArray = fc.integer({ min: 101, max: 150 }).map((n) => Array.from({ length: n }, () => userMessage));

const badMessages = fc.oneof(nonArray, fc.constant([]), tooLongArray);

describe('Property 14: messages length and type validation', () => {
  it('rejects a non-array, empty, or over-long messages value with an error naming messages', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 50 }), badMessages, (designId, messages) => {
        const result = validateChatRequest({ designId, messages });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toContain('messages');
      }),
      { numRuns: 100 },
    );
  });

  it('rejects a body with messages missing', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 50 }), (designId) => {
        const result = validateChatRequest({ designId });
        expect(result.ok).toBe(false);
        if (!result.ok) expect(result.error).toContain('messages');
      }),
      { numRuns: 100 },
    );
  });
});
