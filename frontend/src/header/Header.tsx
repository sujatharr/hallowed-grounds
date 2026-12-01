import { useEffect, useState } from 'react';
import { getDemoInfo } from '../api/demoInfo';
import type { ApiError } from '../api/errors';
import type { Design, DesignSummary } from '../api/types';
import { AccessCodeField } from './AccessCodeField';
import { DayNightToggle } from './DayNightToggle';
import { DesignSelector } from './DesignSelector';
import { NewDesignForm } from './NewDesignForm';
import { PetsToggle } from './PetsToggle';
import './Header.css';

export interface HeaderProps {
  summaries: DesignSummary[];
  selectedId: string | null;
  /** True while a list or get-design request is pending. */
  loading: boolean;
  /** Error from the last list or get-design request, or null. */
  error: ApiError | null;
  onSelect: (id: string) => void;
  /** Called with the Design returned by a successful create. */
  onCreated: (design: Design) => void;
  /** The current Design, or null. */
  design: Design | null;
  /** Requests a change to the pets setting; rejects on failure. */
  onSetPets: (next: boolean) => Promise<void>;
  /** Called after the access code is saved. */
  onAccessCodeSaved?: () => void;
  /** Save_Status text: '', 'Saving…' or 'Saved'. Nothing is rendered when empty. */
  saveStatusText?: string;
}

export function Header({ summaries, selectedId, loading, error, onSelect, onCreated, design, onSetPets, onAccessCodeSaved, saveStatusText = '' }: HeaderProps) {
  const [draftHours, setDraftHours] = useState<number | null>(null);
  useEffect(() => {
    let active = true;
    try {
      getDemoInfo().then(
        (info) => {
          if (active && info && info.demoSeed === true && typeof info.draftMaxAgeHours === 'number') {
            setDraftHours(info.draftMaxAgeHours);
          }
        },
        () => {}, // a failed fetch shows nothing and sets no error
      );
    } catch {
      // ignore
    }
    return () => {
      active = false;
    };
  }, []);
  return (
    <header className="header">
      <h1 className="header__title">Hallowed Grounds</h1>
      <div className="header__controls">
        <DesignSelector summaries={summaries} selectedId={selectedId} onSelect={onSelect} />
        {saveStatusText !== '' && (
          <span className="header__save-status" role="status">
            {saveStatusText}
          </span>
        )}
        {loading && (
          <span className="header__loading" role="status" aria-live="polite">
            Loading…
          </span>
        )}
        <PetsToggle design={design} onChange={onSetPets} />
        <DayNightToggle />
        <AccessCodeField onSaved={onAccessCodeSaved} />
      </div>
      {draftHours !== null && (
        <p className="header__draft-notice">
          Drafts are kept for {draftHours} hours
        </p>
      )}
      {error && (
        <p className="header__error" role="alert">
          {error.message}
        </p>
      )}
      <details className="header__new">
        <summary className="header__new-summary">New design</summary>
        <NewDesignForm onCreated={onCreated} />
      </details>
    </header>
  );
}
