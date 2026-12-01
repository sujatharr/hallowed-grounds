import type { ClaudeMessage } from '../claude/types.js';

export interface ChatCaps {
  maxMessageChars: number;
  maxHistoryMessages: number;
  maxTotalChars: number;
}

export type ChatCapsResult = { ok: true } | { ok: false; error: string };

const TOO_LONG_CONVERSATION = 'This conversation is too long. Start a new conversation.';

function textLength(message: ClaudeMessage): number {
  let total = 0;
  for (const block of message.content) {
    if (block.type === 'text') total += block.text.length;
  }
  return total;
}

/**
 * Size caps for a chat request, applied after validateChatRequest.
 * The per-message cap applies to user messages only; assistant messages
 * count toward the total.
 */
export function checkChatCaps(messages: ClaudeMessage[], caps: ChatCaps): ChatCapsResult {
  if (messages.length > caps.maxHistoryMessages) {
    return { ok: false, error: TOO_LONG_CONVERSATION };
  }

  let total = 0;
  for (const message of messages) {
    const len = textLength(message);
    if (message.role === 'user' && len > caps.maxMessageChars) {
      return {
        ok: false,
        error: `Your message is too long. Keep it under ${caps.maxMessageChars} characters.`,
      };
    }
    total += len;
  }

  if (total > caps.maxTotalChars) {
    return { ok: false, error: TOO_LONG_CONVERSATION };
  }
  return { ok: true };
}
