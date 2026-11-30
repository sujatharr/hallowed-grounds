// Hook wiring conversation.ts to the Api_Client, with the Conversation_Counter stale-response guard.
import { useCallback, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { getDesign, postChat } from '../api/client';
import type { ApiError } from '../api/errors';
import { isFreshResponse, type RequestTag } from '../api/requestGuard';
import type { ChatMessage, Design, ToolCallRecord } from '../api/types';
import { changedDesign } from './designChangeDetection';
import {
  toWireMessages,
  conversationReducer,
  initialConversation,
  isBlank,
  isCurrentTag,
  type ConversationState,
} from './conversation';

export function useChat(
  designId: string | null,
  onDesignUpdated: (d: Design) => void,
  /** Called for each successful create_draft call in a fresh reply. */
  onDraftCreated?: (call: ToolCallRecord) => void,
  /** Called when the design id changes. Returns true when the change is a Draft switch that keeps the conversation. */
  keepConversationFor?: (designId: string | null) => boolean,
): {
  state: ConversationState;
  pending: boolean;
  error: ApiError | null;
  send: (text: string) => void;
} {
  const [state, dispatch] = useReducer(conversationReducer, initialConversation);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  const counterRef = useRef(state.counter);
  // Design_Id_Guard: the current design id and one Request_Sequence per request kind.
  const designIdRef = useRef(designId);
  const chatSeqRef = useRef(0);
  const designFetchSeqRef = useRef(0);
  designIdRef.current = designId;

  // Reset the Conversation whenever the loaded design changes (7.4).
  useLayoutEffect(() => {
    // A create_draft switch keeps the messages and the counter (7.28, 7.29).
    if (keepConversationFor?.(designId)) return;
    dispatch({ type: 'reset' });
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
      const messages = toWireMessages([...state.messages, userMessage]);

      dispatch({ type: 'submit_user', content: text });
      setError(null);
      setPending(true);

      const chatTag: RequestTag = { designId, sequence: ++chatSeqRef.current };
      const isChatFresh = () =>
        isCurrentTag(tag, counterRef.current) &&
        isFreshResponse(chatTag, { designId: designIdRef.current ?? '', sequence: chatSeqRef.current });

      postChat({ designId, messages }).then(
        (response) => {
          if (!isChatFresh()) return;
          dispatch({
            type: 'receive_reply',
            content: response.reply,
            toolCalls: response.toolCalls,
          });
          setPending(false);
          for (const call of response.toolCalls) {
            if (call.name === 'create_draft' && call.status === 'ok') onDraftCreated?.(call);
          }
          if (response.design !== null) {
            onDesignUpdated(response.design);
          } else if (changedDesign(response.toolCalls)) {
            // The turn changed the design but returned none: fetch it, then the check refetch runs once.
            const fetchTag: RequestTag = { designId, sequence: ++designFetchSeqRef.current };
            getDesign(designId).then(
              (d) => {
                if (!isCurrentTag(tag, counterRef.current)) return;
                if (!isFreshResponse(fetchTag, { designId: designIdRef.current ?? '', sequence: designFetchSeqRef.current })) return;
                if (d.id !== designId) return;
                onDesignUpdated(d);
              },
              (err: unknown) => {
                if (!isCurrentTag(tag, counterRef.current)) return;
                if (!isFreshResponse(fetchTag, { designId: designIdRef.current ?? '', sequence: designFetchSeqRef.current })) return;
                setError(err as ApiError);
              },
            );
          }
        },
        (err: unknown) => {
          if (!isChatFresh()) return;
          setPending(false);
          setError(err as ApiError);
        },
      );
    },
    [designId, pending, state.messages, onDesignUpdated, onDraftCreated],
  );

  return { state, pending, error, send };
}
