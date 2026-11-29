import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  conversationReducer,
  isCurrentTag,
  type ConversationAction,
  type ConversationState,
} from './conversation';

const messageArb = fc.record({
  role: fc.constantFrom('user' as const, 'assistant' as const),
  content: fc.string(),
});

const stateArb: fc.Arbitrary<ConversationState> = fc.record({
  messages: fc.array(messageArb, { maxLength: 10 }),
  counter: fc.nat(),
});

const whitespaceArb = fc
  .array(fc.constantFrom(' ', '\t', '\n', '\r', '\v', '\f', '\u00a0', '\u2003', '\u2028', '\ufeff'))
  .map((chars) => chars.join(''));

describe('conversation properties', () => {
  it('Feature: hallowed-grounds-web-app, Property 5: Submitting a blank or whitespace-only message never changes the Conversation', () => {
    // **Validates: Requirements 7.5**
    fc.assert(
      fc.property(stateArb, whitespaceArb, (state, content) => {
        const next = conversationReducer(state, { type: 'submit_user', content });
        expect(next.messages).toBe(state.messages);
        expect(next.messages).toEqual(state.messages);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: hallowed-grounds-web-app, Property 6: Submitting a non-blank message always appends exactly one user message', () => {
    // **Validates: Requirements 7.1**
    const nonBlankArb = fc.string().filter((s) => s.trim().length > 0);
    fc.assert(
      fc.property(stateArb, nonBlankArb, (state, content) => {
        const next = conversationReducer(state, { type: 'submit_user', content });
        expect(next.messages).toHaveLength(state.messages.length + 1);
        expect(next.messages.slice(0, -1)).toEqual(state.messages);
        expect(next.messages[next.messages.length - 1]).toEqual({ role: 'user', content });
        expect(next.counter).toBe(state.counter);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: hallowed-grounds-web-app, Property 7: Receiving a reply always appends exactly one assistant message', () => {
    // **Validates: Requirements 7.2**
    fc.assert(
      fc.property(stateArb, fc.string().filter((s) => s.trim().length > 0), (state, content) => {
        const next = conversationReducer(state, { type: 'receive_reply', content });
        expect(next.messages).toHaveLength(state.messages.length + 1);
        expect(next.messages.slice(0, -1)).toEqual(state.messages);
        expect(next.messages[next.messages.length - 1]).toEqual({ role: 'assistant', content });
        expect(next.counter).toBe(state.counter);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: hallowed-grounds-web-app, Property 10: Reset clears messages and increments the Conversation_Counter by exactly one', () => {
    // **Validates: Requirements 7.4, 7.10**
    fc.assert(
      fc.property(stateArb, fc.string(), (state, content) => {
        const next = conversationReducer(state, { type: 'reset' });
        expect(next.messages).toEqual([]);
        expect(next.counter).toBe(state.counter + 1);

        expect(conversationReducer(state, { type: 'submit_user', content }).counter).toBe(
          state.counter,
        );
        expect(conversationReducer(state, { type: 'receive_reply', content }).counter).toBe(
          state.counter,
        );
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: hallowed-grounds-web-app, Property 11: A response tagged before any reset is never current afterwards', () => {
    // **Validates: Requirements 7.9, 7.10, 7.11**
    const actionArb: fc.Arbitrary<ConversationAction> = fc.oneof(
      fc.string().map((content) => ({ type: 'submit_user' as const, content })),
      fc.string().map((content) => ({ type: 'receive_reply' as const, content })),
      fc.constant({ type: 'reset' as const }),
    );
    const run = (state: ConversationState, actions: ConversationAction[]) =>
      actions.reduce(conversationReducer, state);

    // At least one reset: the captured tag is never current afterwards.
    fc.assert(
      fc.property(
        stateArb,
        fc.array(actionArb, { maxLength: 15 }),
        fc.array(actionArb, { maxLength: 15 }),
        (state, before, after) => {
          const final = run(state, [...before, { type: 'reset' }, ...after]);
          const tag = run(state, before).counter;
          expect(isCurrentTag(tag, final.counter)).toBe(false);
        },
      ),
      { numRuns: 100 },
    );

    // No reset: the tag stays current.
    const nonResetArb = actionArb.filter((a) => a.type !== 'reset');
    fc.assert(
      fc.property(stateArb, fc.array(nonResetArb, { maxLength: 15 }), (state, actions) => {
        expect(isCurrentTag(state.counter, run(state, actions).counter)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});
