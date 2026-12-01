import { describe, expect, it } from 'vitest';

import type { ClaudeMessage } from '../../src/claude/types.js';
import { checkChatCaps } from '../../src/protection/chatCaps.js';

function msg(role: 'user' | 'assistant', len: number): ClaudeMessage {
  return { role, content: [{ type: 'text', text: 'x'.repeat(len) }] };
}

const caps = { maxMessageChars: 10, maxHistoryMessages: 4, maxTotalChars: 30 };

describe('checkChatCaps', () => {
  it('accepts a request exactly at every cap', () => {
    // 4 messages, one user message of 10 chars, total 30.
    const messages = [msg('user', 10), msg('assistant', 10), msg('user', 5), msg('assistant', 5)];
    expect(checkChatCaps(messages, caps)).toEqual({ ok: true });
  });

  it('accepts the default caps at their limits', () => {
    const defaults = { maxMessageChars: 2000, maxHistoryMessages: 40, maxTotalChars: 20000 };
    const messages = Array.from({ length: 40 }, (_, i) =>
      msg(i % 2 === 0 ? 'user' : 'assistant', 500),
    );
    expect(checkChatCaps(messages, defaults)).toEqual({ ok: true });
    expect(checkChatCaps([...messages, msg('user', 1)], defaults).ok).toBe(false);
    expect(checkChatCaps([msg('user', 2001)], defaults).ok).toBe(false);
  });

  it('rejects one message over the history cap and says to start a new conversation', () => {
    const messages = [msg('user', 1), msg('assistant', 1), msg('user', 1), msg('assistant', 1), msg('user', 1)];
    const r = checkChatCaps(messages, caps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.toLowerCase()).toContain('new conversation');
  });

  it('rejects a user message one character over and names the limit', () => {
    const r = checkChatCaps([msg('user', 11)], caps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain('10');
  });

  it('rejects a total one character over and says to start a new conversation', () => {
    const messages = [msg('user', 10), msg('assistant', 10), msg('user', 10), msg('assistant', 1)];
    const r = checkChatCaps(messages, caps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.toLowerCase()).toContain('new conversation');
  });

  it('does not apply the per-message cap to assistant messages but counts them in the total', () => {
    expect(checkChatCaps([msg('assistant', 25), msg('user', 5)], caps)).toEqual({ ok: true });
    const r = checkChatCaps([msg('assistant', 28), msg('user', 5)], caps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.toLowerCase()).toContain('new conversation');
  });
});
