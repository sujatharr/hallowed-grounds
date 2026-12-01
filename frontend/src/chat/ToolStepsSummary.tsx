// Collapsible summary of the tool steps for one assistant reply.
import { useState } from 'react';
import type { ToolCallRecord } from '../api/types';
import { summariseSteps } from './stepSummary';
import { toolLabel } from './toolLabel';

export function ToolStepsSummary({ steps }: { steps: readonly ToolCallRecord[] }) {
  const [expanded, setExpanded] = useState(false);
  const summary = summariseSteps(steps);
  if (!summary) return null;

  return (
    <div className="chat-steps">
      <button
        type="button"
        className={`chat-steps__toggle${summary.lastFailed ? ' chat-steps__toggle--failed' : ''}`}
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
      >
        <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
        <span>{summary.text}</span>
        {summary.lastFailed && <span className="chat-steps__sr-only">last step failed</span>}
      </button>
      {expanded && (
        <ul className="chat-steps__list">
          {steps.map((step, i) => (
            <li key={i} className={`chat-steps__step chat-steps__step--${step.status}`}>
              <span aria-hidden="true">{step.status === 'ok' ? '✓' : '✗'}</span>{' '}
              <span>{toolLabel(step.name)}</span>
              <span className="chat-steps__sr-only">
                {step.status === 'ok' ? ' succeeded' : ' failed'}
              </span>
              {step.status === 'error' && step.reason ? (
                <span className="chat-steps__reason">{` - ${step.reason}`}</span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
