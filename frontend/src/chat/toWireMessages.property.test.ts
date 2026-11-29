import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import { toWireMessages, type ConversationMessage } from './conversation';

const toolCallArb = fc.record({
  name: fc.string(),
  arguments: fc.dictionary(fc.string(), fc.jsonValue()),
  status: fc.constantFrom('ok' as const, 'error' as const),
});

const messageArb: fc.Arbitrary<ConversationMessage> = fc
  .record(
    {
      role: fc.constantFrom('user' as const, 'assistant' as const),
      content: fc.string(),
      toolCalls: fc.array(toolCallArb, { maxLength: 4 }),
    },
    { requiredKeys: ['role', 'content'] },
  )
  .map((m) => m as ConversationMessage);

describe('toWireMessages', () => {
  // Feature: haunted-ui, Property 27: wire messages carry only role and content
  it('keeps length and order, with exactly the keys role and content', () => {
    // **Validates: Requirements 28.27**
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
});
