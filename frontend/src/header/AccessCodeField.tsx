import { useEffect, useState, type FormEvent } from 'react';
import { clearAccessCode, hasAccessCode, setAccessCode, subscribeAccessCode } from '../access/accessCode';
import './AccessCodeField.css';

/**
 * Header field for the demo access code. Shows a masked input and Save when no
 * code is stored, and "Access code set" with Clear when one is. The code text is
 * never rendered.
 */
export function AccessCodeField({ onSaved }: { onSaved?: () => void } = {}) {
  const [isSet, setIsSet] = useState<boolean>(() => hasAccessCode());
  const [draft, setDraft] = useState('');

  useEffect(() => {
    const sync = () => setIsSet(hasAccessCode());
    sync();
    return subscribeAccessCode(sync);
  }, []);

  function handleSave(e: FormEvent): void {
    e.preventDefault();
    const code = draft.trim();
    if (code === '') return;
    setAccessCode(code);
    setDraft('');
    onSaved?.();
  }

  if (isSet) {
    return (
      <div className="access-code">
        <span className="access-code__status">Access code set</span>
        <button type="button" className="access-code__button" onClick={clearAccessCode}>
          Clear
        </button>
      </div>
    );
  }

  return (
    <form className="access-code" onSubmit={handleSave}>
      <input
        className="access-code__input"
        type="password"
        autoComplete="off"
        placeholder="Enter access code"
        aria-label="Access code"
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
      />
      <button type="submit" className="access-code__button" disabled={draft.trim() === ''}>
        Save
      </button>
    </form>
  );
}
