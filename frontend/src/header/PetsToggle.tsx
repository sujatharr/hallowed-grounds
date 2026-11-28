import { useState } from 'react';
import type { Design } from '../api/types';
import './PetsToggle.css';

export interface PetsToggleProps {
  design: Design | null;
  /** Requests the new value. Rejects on failure. */
  onChange: (next: boolean) => Promise<void>;
}

export function PetsToggle({ design, onChange }: PetsToggleProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checked = design?.hasPets === true;

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const next = e.target.checked;
    setPending(true);
    setError(null);
    try {
      await onChange(next);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Could not update the pets setting.');
    } finally {
      setPending(false);
    }
  }

  const disabled = design === null || pending;
  return (
    <div className="pets-toggle">
      <label className={`pets-toggle__label${disabled ? ' pets-toggle__label--disabled' : ''}`}>
        <input
          type="checkbox"
          className="pets-toggle__input"
          checked={checked}
          disabled={disabled}
          onChange={handleChange}
        />
        Pets
      </label>
      {error && (
        <span className="pets-toggle__error" role="alert">
          {error}
        </span>
      )}
    </div>
  );
}
