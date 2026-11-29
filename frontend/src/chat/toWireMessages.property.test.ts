import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { toWireMessages, type ConversationMessage } from './conversation';

const toolCallArb = fc.record({
  name: fc.string(),
  arguments: fc.dictionary(fc.string(), fc.jsonValue()),
  status: fc.constantFrom('ok' as const, 'error' as const),
});

// Non-blank content of at most 20000 characters (the range the backend accepts).
const nonBlankContentArb = fc
  .string({ minLength: 1, maxLength: 200 })
  .filter((s) => s.trim().length > 0);

const messageArb: fc.Arbitrary<ConversationMessage> = fc
  .record(
    {
      role: fc.constantFrom('user' as const, 'assistant' as const),
      content: nonBlankContentArb,
      toolCalls: fc.array(toolCallArb, { maxLength: 4 }),
    },
    { requiredKeys: ['role', 'content'] },
  )
  .map((m) => m as ConversationMessage);

describe('toWireMessages', () => {
  // Feature: haunted-ui, Property 27: wire messages carry only role and content
  it('keeps length and order, with exactly the keys role and content, for non-blank content', () => {
    // **Validates: Requirements 28.27, 3.5**
    fc.assert(
      fc.property(fc.array(messageArb, { maxLength: 12 }), (messages) => {
        const wire = toWireMessages(messages);
        expect(wire).toHaveLength(messages.length);
        wire.forEach((w, i) => {
          expect(Object.keys(w).sort()).toEqual(['content', 'role']);
          expect(w.role).toBe(messages[i].role);
          expect(w.content).toBe(messages[i].content);
        });
      }),
      { numRuns: 100 },
    );
  });

  it('keeps a non-blank message of exactly 20000 characters unchanged', () => {
    // **Validates: Requirements 3.5**
    const content = 'a'.repeat(20000);
    const wire = toWireMessages([{ role: 'user', content }]);
    expect(wire).toEqual([{ role: 'user', content }]);
  });
});
