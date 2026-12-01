// Hook wiring conversation.ts to the Api_Client, with the Conversation_Counter stale-response guard.
import { useCallback, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { getDesign, postChat } from '../api/client';
import { DEFAULT_MESSAGES, type ApiError } from '../api/errors';
import { isFreshResponse, type RequestTag } from '../api/requestGuard';
import type { ChatMessage, Design } from '../api/types';
import type { SaveStatusAction } from '../header/saveStatus';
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
  /** Called with createdDraftId when a fresh reply carries one. */
  onDraftCreated?: (draftId: string) => void,
  /** Called when the design id changes. Returns true when the change is a Draft switch that keeps the conversation. */
  keepConversationFor?: (designId: string | null) => boolean,
  /** Receives Save_Status actions for each chat request. */
  onSaveStatus?: (action: SaveStatusAction) => void,
): {
  state: ConversationState;
  pending: boolean;
  error: ApiError | null;
  send: (text: string) => void;
  restoredText: { text: string } | null;
  /** Removes the Access_Code_Message from the conversation (called when the code is saved). */
  clearAccessPrompt: () => void;
} {
  const [state, dispatch] = useReducer(conversationReducer, initialConversation);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<ApiError | null>(null);
  /** Text of a send refused with 401, for the panel to put back in its input. */
  const [restoredText, setRestoredText] = useState<{ text: string } | null>(null);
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

      onSaveStatus?.({ type: 'request_started' });
      postChat({ designId, messages }).then(
        (response) => {
          if (!isChatFresh()) {
            onSaveStatus?.({ type: 'request_failed' });
            return;
          }
          onSaveStatus?.({
            type: 'request_succeeded',
            isDesignChange: response.design !== null || changedDesign(response.toolCalls),
          });
          dispatch({
            type: 'receive_reply',
            content: response.reply,
            toolCalls: response.toolCalls,
          });
          setPending(false);
          if (response.createdDraftId !== undefined) onDraftCreated?.(response.createdDraftId);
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
          onSaveStatus?.({ type: 'request_failed' });
          if (!isChatFresh()) return;
          setPending(false);
          const apiErr = err as ApiError;
          if (apiErr.info?.kind === 'unauthorized') {
            dispatch({ type: 'access_required', content: apiErr.message });
            setRestoredText({ text });
            return;
          }
          setError(apiErr);
        },
      );
    },
    [designId, pending, state.messages, onDesignUpdated, onDraftCreated, onSaveStatus],
  );

  const clearAccessPrompt = useCallback(() => {
    dispatch({ type: 'access_code_saved', content: DEFAULT_MESSAGES.unauthorized });
  }, []);

  return { state, pending, error, send, restoredText, clearAccessPrompt };
}
