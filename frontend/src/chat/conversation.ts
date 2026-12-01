// Pure Conversation state transitions. No React, no network.
import type { ChatMessage, ToolCallRecord } from '../api/types';

/** Frontend-only message: a wire ChatMessage plus the tool steps behind an assistant reply. */
export interface ConversationMessage extends ChatMessage {
  toolCalls?: ToolCallRecord[];
}

export interface ConversationState {
  messages: ConversationMessage[];
  /** Conversation_Counter: starts at 0, +1 on every reset, never persisted. */
  counter: number;
}

export type ConversationAction =
  | { type: 'submit_user'; content: string }
  | { type: 'receive_reply'; content: string; toolCalls?: ToolCallRecord[] }
  | { type: 'access_required'; content: string }
  | { type: 'access_code_saved'; content: string }
  | { type: 'reset' };

export const initialConversation: ConversationState = { messages: [], counter: 0 };

/** Shown in place of an assistant reply that came back empty. */
export const EMPTY_REPLY_FALLBACK =
  'I did not have anything to say for that one. Try asking again, or ask for one thing at a time.';

/** Longest message content the backend accepts. */
const MAX_CONTENT_LENGTH = 20000;

/** True for the empty string and for whitespace-only input. */
export function isBlank(input: string): boolean {
  return input.trim().length === 0;
}

/**
 * Strips the Frontend-only fields so only `role` and `content` go on the wire.
 * Blank user messages are dropped, blank assistant content becomes the fallback,
 * and content is clamped to 20000 characters.
 */
export function toWireMessages(messages: ConversationMessage[]): ChatMessage[] {
  const wire: ChatMessage[] = [];
  for (const m of messages) {
    let content = m.content;
    if (isBlank(content)) {
      if (m.role === 'user') continue;
      content = EMPTY_REPLY_FALLBACK;
    }
    wire.push({ role: m.role, content: content.slice(0, MAX_CONTENT_LENGTH) });
  }
  return wire;
}

/** True when a response tag captured at send time still matches the current counter. */
export function isCurrentTag(tag: number, counter: number): boolean {
  return tag === counter;
}

export function conversationReducer(
  state: ConversationState,
  action: ConversationAction,
): ConversationState {
  switch (action.type) {
    case 'submit_user':
      if (isBlank(action.content)) return state;
      return {
        ...state,
        messages: [...state.messages, { role: 'user', content: action.content }],
      };
    case 'receive_reply': {
      const content = isBlank(action.content) ? EMPTY_REPLY_FALLBACK : action.content;
      return {
        ...state,
        messages: [
          ...state.messages,
          action.toolCalls === undefined
            ? { role: 'assistant', content }
            : { role: 'assistant', content, toolCalls: action.toolCalls },
        ],
      };
    }
    case 'access_required': {
      // The send was refused: drop the unsent user message (the panel restores its text) and show the prompt.
      const last = state.messages[state.messages.length - 1];
      const kept = last && last.role === 'user' ? state.messages.slice(0, -1) : state.messages;
      // Idempotent: if the prompt is already the last kept message, add nothing.
      const tail = kept[kept.length - 1];
      if (tail && tail.role === 'assistant' && tail.content === action.content) {
        return { ...state, messages: kept };
      }
      return { ...state, messages: [...kept, { role: 'assistant', content: action.content }] };
    }
    case 'access_code_saved':
      return { ...state, messages: state.messages.filter((m) => m.content !== action.content) };
    case 'reset':
      return { messages: [], counter: state.counter + 1 };
  }
}
