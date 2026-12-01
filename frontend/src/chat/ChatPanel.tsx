// Chat panel: conversation list, thinking indicator, tool steps, error, and input.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { Design } from '../api/types';
import { PanelHeader } from '../components/PanelHeader';
import type { SaveStatusAction } from '../header/saveStatus';
import { EMPTY_REPLY_FALLBACK, isBlank } from './conversation';
import { MessageText } from './MessageText';
import { ToolStepsSummary } from './ToolStepsSummary';
import { useChat } from './useChat';
import './ChatPanel.css';

export interface ChatPanelProps {
  designId: string | null;
  onDesignUpdated: (d: Design) => void;
  /** Called with the Conversation_Counter on mount and whenever it changes (design switch or new design). */
  onCounterChange?: (counter: number) => void;
  /** True while the body is shown. Defaults to open. When false the panel is the Collapsed_Bar. */
  open?: boolean;
  onToggle?: () => void;
  /** Called with the createdDraftId of a reply. */
  onDraftCreated?: (draftId: string) => void;
  /** Returns true when a design id change is a Draft switch that keeps the conversation. */
  keepConversationFor?: (designId: string | null) => boolean;
  /** Hands the parent a function that removes the Access_Code_Message from the conversation. */
  onClearAccessPromptReady?: (clear: () => void) => void;
  /** Receives Save_Status actions for each chat request. */
  onSaveStatus?: (action: SaveStatusAction) => void;
}

const NOOP = () => {};

export function ChatPanel({ designId, onDesignUpdated, onCounterChange, open = true, onToggle = NOOP, onDraftCreated, keepConversationFor, onClearAccessPromptReady, onSaveStatus }: ChatPanelProps) {
  const { state, pending, error, send, restoredText, clearAccessPrompt } = useChat(designId, onDesignUpdated, onDraftCreated, keepConversationFor, onSaveStatus);
  useEffect(() => {
    onClearAccessPromptReady?.(clearAccessPrompt);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearAccessPrompt]);
  const counter = state.counter;
  useEffect(() => {
    onCounterChange?.(counter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counter]);
  const [input, setInput] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

  // A send refused for a missing access code keeps the typed text (1.15).
  useEffect(() => {
    if (restoredText) setInput((current) => (current === '' ? restoredText.text : current));
  }, [restoredText]);

  const noDesign = designId === null;
  const sendDisabled = noDesign || pending;

  // Scroll to the newest message when the list grows (8.5).
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [state.messages.length]);

  const submit = () => {
    if (sendDisabled || isBlank(input)) return;
    send(input);
    setInput('');
  };

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <section className={open ? 'chat-panel' : 'chat-panel chat-panel--collapsed'} aria-label="Chat">
      <PanelHeader title="Chat" bodyId="chat-panel-body" open={open} onToggle={onToggle} headingClassName="chat-panel__heading" />
      <div id="chat-panel-body" className="chat-panel__body" hidden={!open} inert={!open}>
      <div className="chat-panel__messages" ref={listRef} role="log" aria-live="polite">
        {state.messages.map((m, i) => (
          <div
            key={i}
            className={`chat-panel__message chat-panel__message--${m.role}`}
            data-testid={`message-${m.role}`}
          >
            <span className="chat-panel__role">{m.role === 'user' ? 'You' : 'Groundskeeper'}</span>
            <div className="chat-panel__text">
              {m.role === 'assistant' ? (
                <MessageText text={isBlank(m.content) ? EMPTY_REPLY_FALLBACK : m.content} />
              ) : (
                m.content
              )}
            </div>
            {m.toolCalls && m.toolCalls.length > 0 && <ToolStepsSummary steps={m.toolCalls} />}
          </div>
        ))}
        {pending && (
          <div className="chat-panel__thinking" role="status" data-testid="thinking">
            Thinking…
          </div>
        )}
        {error && (
          <div className="chat-panel__error" role="alert">
            {error.message}
          </div>
        )}
      </div>
      <form className="chat-panel__form" onSubmit={onSubmit}>
        <label className="chat-panel__label" htmlFor="chat-input">
          Message
        </label>
        <input
          id="chat-input"
          className="chat-panel__input"
          type="text"
          value={input}
          disabled={noDesign}
          placeholder={noDesign ? 'Choose or create a design first' : 'Ask the groundskeeper'}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
        />
        <button className="chat-panel__send" type="submit" disabled={sendDisabled}>
          Send
        </button>
      </form>
      </div>
    </section>
  );
}
