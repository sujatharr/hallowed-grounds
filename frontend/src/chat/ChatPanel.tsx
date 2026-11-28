// Chat panel: conversation list, thinking indicator, tool steps, error, and input.
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { Design, ToolCallRecord } from '../api/types';
import { isBlank } from './conversation';
import { useChat } from './useChat';
import './ChatPanel.css';

export interface ChatPanelProps {
  designId: string | null;
  onDesignUpdated: (d: Design) => void;
  /** Called with the Conversation_Counter on mount and whenever it changes (design switch or new design). */
  onCounterChange?: (counter: number) => void;
}

const TOOL_LABELS: Record<string, string> = {
  list_designs: 'Listed designs',
  create_design: 'Created a design',
  get_design: 'Looked at the design',
  add_bed: 'Added a bed',
  remove_item: 'Removed an item',
};

export function toolLabel(name: string): string {
  return Object.prototype.hasOwnProperty.call(TOOL_LABELS, name) ? TOOL_LABELS[name] : name;
}

function ToolSteps({ steps }: { steps: ToolCallRecord[] }) {
  return (
    <ul className="chat-panel__steps" aria-label="Tool steps">
      {steps.map((step, i) => (
        <li key={i} className={`chat-panel__step chat-panel__step--${step.status}`}>
          <span aria-hidden="true">{step.status === 'ok' ? '✓' : '✗'}</span>{' '}
          <span>{toolLabel(step.name)}</span>
          <span className="chat-panel__step-status">
            {step.status === 'ok' ? ' (ok)' : ' (error)'}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function ChatPanel({ designId, onDesignUpdated, onCounterChange }: ChatPanelProps) {
  const { state, pending, toolSteps, error, send } = useChat(designId, onDesignUpdated);
  const counter = state.counter;
  useEffect(() => {
    onCounterChange?.(counter);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [counter]);
  const [input, setInput] = useState('');
  const listRef = useRef<HTMLDivElement>(null);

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

  let lastAssistant = -1;
  state.messages.forEach((m, i) => {
    if (m.role === 'assistant') lastAssistant = i;
  });

  return (
    <section className="chat-panel" aria-label="Chat">
      <div className="chat-panel__messages" ref={listRef} role="log" aria-live="polite">
        {state.messages.map((m, i) => (
          <div
            key={i}
            className={`chat-panel__message chat-panel__message--${m.role}`}
            data-testid={`message-${m.role}`}
          >
            <span className="chat-panel__role">{m.role === 'user' ? 'You' : 'Groundskeeper'}</span>
            <p className="chat-panel__text">{m.content}</p>
            {i === lastAssistant && toolSteps && toolSteps.length > 0 && (
              <ToolSteps steps={toolSteps} />
            )}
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
    </section>
  );
}
