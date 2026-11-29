/**
 * Bug condition exploration tests for the empty-chat-reply bugfix (Bug 2, frontend).
 * These MUST FAIL on unfixed code. Do not weaken them.
 *
 * **Validates: Requirements 1.4, 2.4**
 */
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';

import {
  conversationReducer,
  initialConversation,
  toWireMessages,
  type ConversationMessage,
} from './conversation';

const MAX = 20000;

function assertValidWire(wire: { role: string; content: unknown }[]) {
  for (const m of wire) {
    expect(['user', 'assistant']).toContain(m.role);
    expect(typeof m.content).toBe('string');
    const c = m.content as string;
    expect(c.trim().length).toBeGreaterThan(0);
    expect(c.length).toBeLessThanOrEqual(MAX);
  }
}

describe('Bug 2: blank assistant reply poisons later requests', () => {
  it('a blank reply followed by a new user message yields only valid wire messages', () => {
    let s = conversationReducer(initialConversation, { type: 'submit_user', content: 'add a path' });
    s = conversationReducer(s, {
      type: 'receive_reply',
      content: '',
      toolCalls: [{ name: 'add_structure', arguments: {}, status: 'ok' }],
    });
    s = conversationReducer(s, { type: 'submit_user', content: 'add another bed' });
    const wire = toWireMessages(s.messages);
    assertValidWire(wire);
  });

  it('the reducer stores a non-blank fallback for a blank reply and keeps toolCalls', () => {
    const toolCalls = [{ name: 'add_bed', arguments: {}, status: 'ok' as const }];
    const s = conversationReducer(initialConversation, { type: 'receive_reply', content: '  ', toolCalls });
    const m = s.messages[0]!;
    expect(m.content.trim().length).toBeGreaterThan(0);
    expect(m.toolCalls).toEqual(toolCalls);
  });

  it('property: any history with blank or over-long content gives a valid wire list', () => {
    const msgArb: fc.Arbitrary<ConversationMessage> = fc.record({
      role: fc.constantFrom('user' as const, 'assistant' as const),
      content: fc.oneof(
        fc.string(),
        fc.constantFrom('', ' ', '\n\t '),
        fc.integer({ min: MAX + 1, max: MAX + 50 }).map((n) => 'x'.repeat(n)),
      ),
    });
    fc.assert(
      fc.property(fc.array(msgArb, { maxLength: 8 }), (messages) => {
        assertValidWire(toWireMessages(messages));
      }),
      { numRuns: 100 },
    );
  });
});
