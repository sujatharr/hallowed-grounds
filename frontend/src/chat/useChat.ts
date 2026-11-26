// Hook wiring conversation.ts to the Api_Client, with the Conversation_Counter stale-response guard.
import { useCallback, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { postChat } from '../api/client';
import type { ApiError } from '../api/errors';
import type { ChatMessage, Design, ToolCallRecord } from '../api/types';
import {
  conversationReducer,
  initialConversation,
  isBlank,
  isCurrentTag,
  type ConversationState,
} from './conversation';

export function useChat(
  designId: string | null,
  onDesignUpdated: (d: Design) => void,
): {
  state: ConversationState;
  pending: boolean;
  toolSteps: ToolCallRecord[] | null;
  error: ApiError | null;
  send: (text: string) => void;
} {
  const [state, dispatch] = useReducer(conversationReducer, initialConversation);
  const [pending, setPending] = useState(false);
  const [toolSteps, setToolSteps] = useState<ToolCallRecord[] | null>(null);
  const [error, setError] = useState<ApiError | null>(null);
  const counterRef = useRef(state.counter);

  // Reset the Conversation whenever the loaded design changes (7.4).
  useLayoutEffect(() => {
    dispatch({ type: 'reset' });
    setToolSteps(null);
    setError(null);
    setPending(false);
  }, [designId]);

  // Mirror the reducer's counter after every commit, for use in async callbacks.
  useLayoutEffect(() => {
    counterRef.current = state.counter;
  });

  const send = useCallback(
    (text: string) => {
      if (designId === null || isBlank(text) || pending) return;
      const tag = counterRef.current;
      const userMessage: ChatMessage = { role: 'user', content: text };
      const messages = [...state.messages, userMessage];

      dispatch({ type: 'submit_user', content: text });
      setToolSteps(null);
      setError(null);
      setPending(true);

      postChat({ designId, messages }).then(
        (response) => {
          if (!isCurrentTag(tag, counterRef.current)) return;
          dispatch({ type: 'receive_reply', content: response.reply });
          setToolSteps(response.toolCalls);
          setPending(false);
          if (response.design !== null) onDesignUpdated(response.design);
        },
        (err: unknown) => {
          if (!isCurrentTag(tag, counterRef.current)) return;
          setPending(false);
          setError(err as ApiError);
        },
      );
    },
    [designId, pending, state.messages, onDesignUpdated],
  );

  return { state, pending, toolSteps, error, send };
}
