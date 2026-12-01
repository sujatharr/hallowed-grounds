import { describe, expect, it } from 'vitest';
import { DEFAULT_MESSAGES } from '../api/errors';
import {
  conversationReducer,
  initialConversation,
  isBlank,
  isCurrentTag,
  type ConversationState,
} from './conversation';

describe('conversationReducer', () => {
  it('starts empty with counter 0', () => {
    expect(initialConversation).toEqual({ messages: [], counter: 0 });
  });

  it('appends a user message', () => {
    const next = conversationReducer(initialConversation, { type: 'submit_user', content: 'hello' });
    expect(next.messages).toEqual([{ role: 'user', content: 'hello' }]);
    expect(next.counter).toBe(0);
  });

  it('appends an assistant message after a user message', () => {
    const s1 = conversationReducer(initialConversation, { type: 'submit_user', content: 'hi' });
    const s2 = conversationReducer(s1, { type: 'receive_reply', content: 'welcome' });
    expect(s2.messages).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'welcome' },
    ]);
    expect(s2.counter).toBe(0);
  });

  it('returns the same reference for empty and whitespace-only input', () => {
    const state: ConversationState = { messages: [{ role: 'user', content: 'x' }], counter: 2 };
    expect(conversationReducer(state, { type: 'submit_user', content: '' })).toBe(state);
    expect(conversationReducer(state, { type: 'submit_user', content: ' \t\n ' })).toBe(state);
  });

  it('reset clears messages and increments the counter by one', () => {
    const state: ConversationState = {
      messages: [
        { role: 'user', content: 'a' },
        { role: 'assistant', content: 'b' },
      ],
      counter: 3,
    };
    expect(conversationReducer(state, { type: 'reset' })).toEqual({ messages: [], counter: 4 });
  });
});

describe('access prompt', () => {
  const prompt = DEFAULT_MESSAGES.unauthorized;
  const countPrompt = (s: ConversationState) => s.messages.filter((m) => m.content === prompt).length;

  it('two consecutive blocked attempts leave exactly one access message', () => {
    let s = initialConversation;
    s = conversationReducer(s, { type: 'submit_user', content: 'first' });
    s = conversationReducer(s, { type: 'access_required', content: prompt });
    s = conversationReducer(s, { type: 'submit_user', content: 'second' });
    s = conversationReducer(s, { type: 'access_required', content: prompt });
    expect(countPrompt(s)).toBe(1);
    expect(s.messages).toEqual([{ role: 'assistant', content: prompt }]);
  });

  it('access_code_saved removes the prompt and keeps all other messages', () => {
    const state: ConversationState = {
      messages: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', content: 'welcome' },
        { role: 'assistant', content: prompt },
      ],
      counter: 1,
    };
    const next = conversationReducer(state, { type: 'access_code_saved', content: prompt });
    expect(next.messages).toEqual([
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'welcome' },
    ]);
    expect(next.counter).toBe(1);
  });

  it('reset followed by one blocked attempt leaves exactly one access message', () => {
    let s: ConversationState = {
      messages: [{ role: 'assistant', content: prompt }],
      counter: 0,
    };
    s = conversationReducer(s, { type: 'reset' });
    s = conversationReducer(s, { type: 'submit_user', content: 'hello' });
    s = conversationReducer(s, { type: 'access_required', content: prompt });
    expect(countPrompt(s)).toBe(1);
    expect(s.messages).toEqual([{ role: 'assistant', content: prompt }]);
  });
});

describe('isBlank', () => {
  it('detects blank input', () => {
    expect(isBlank('')).toBe(true);
    expect(isBlank('   ')).toBe(true);
    expect(isBlank(' a ')).toBe(false);
  });
});

describe('isCurrentTag', () => {
  it('is true only when the tag equals the counter', () => {
    expect(isCurrentTag(2, 2)).toBe(true);
    expect(isCurrentTag(1, 2)).toBe(false);
  });

  it('a tag captured before a reset is stale afterwards', () => {
    const tag = initialConversation.counter;
    const after = conversationReducer(initialConversation, { type: 'reset' });
    expect(isCurrentTag(tag, after.counter)).toBe(false);
  });
});
