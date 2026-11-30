import { useId } from 'react';
import type { DesignSummary } from '../api/types';
import { draftLabel } from './draftLabel';
import './DesignSelector.css';

export interface DesignSelectorProps {
  summaries: DesignSummary[];
  /** id of the loaded design, or null when none is selected. */
  selectedId: string | null;
  /** Called with the chosen design id. */
  onSelect: (id: string) => void;
  disabled?: boolean;
}

export function DesignSelector({ summaries, selectedId, onSelect, disabled = false }: DesignSelectorProps) {
  const selectId = useId();
  const isEmpty = summaries.length === 0;
  const hasSelection = selectedId !== null && summaries.some((s) => s.id === selectedId);

  return (
    <div className="design-selector">
      <label className="design-selector__label" htmlFor={selectId}>
        Design
      </label>
      <select
        id={selectId}
        className="design-selector__select"
        value={hasSelection ? selectedId : ''}
        disabled={disabled || isEmpty}
        onChange={(event) => {
          if (event.target.value !== '') onSelect(event.target.value);
        }}
      >
        {isEmpty ? (
          <option value="">No designs yet</option>
        ) : (
          !hasSelection && (
            <option value="" disabled>
              Choose a design
            </option>
          )
        )}
        {summaries.map((summary) => (
          <option key={summary.id} value={summary.id}>
            {draftLabel(summary, summaries.find((s) => s.id === summary.draftOf))}
          </option>
        ))}
      </select>
    </div>
  );
}
