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
  | { type: 'reset' };

export const initialConversation: ConversationState = { messages: [], counter: 0 };

/** Strips the Frontend-only fields so only `role` and `content` go on the wire. */
export function toWireMessages(messages: ConversationMessage[]): ChatMessage[] {
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

/** True for the empty string and for whitespace-only input. */
export function isBlank(input: string): boolean {
  return input.trim().length === 0;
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
    case 'receive_reply':
      return {
        ...state,
        messages: [
          ...state.messages,
          action.toolCalls === undefined
            ? { role: 'assistant', content: action.content }
            : { role: 'assistant', content: action.content, toolCalls: action.toolCalls },
        ],
      };
    case 'reset':
      return { messages: [], counter: state.counter + 1 };
  }
}
