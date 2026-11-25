import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { validateChatRequest } from '../src/validation/chatRequest.js';

// Feature: groundskeeper-backend, Property 16: A trailing assistant Message is rejected regardless of the rest
// **Validates: Requirements 6.5**

const validMessage = fc.record({
  role: fc.constantFrom('user', 'assistant'),
  content: fc.string({ minLength: 1, maxLength: 100 }),
});

const assistantMessage = fc.record({
  role: fc.constant('assistant'),
  content: fc.string({ minLength: 1, maxLength: 100 }),
});

describe('Property 16: trailing assistant Message rejected', () => {
  it('rejects any otherwise valid request whose last message is from the assistant', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.array(validMessage, { maxLength: 98 }),
        assistantMessage,
        (designId, leading, last) => {
          const result = validateChatRequest({ designId, messages: [...leading, last] });
          expect(result.ok).toBe(false);
          if (!result.ok) expect(result.error).toContain('last message');
        },
      ),
      { numRuns: 100 },
    );
  });
});
