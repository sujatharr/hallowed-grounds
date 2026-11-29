import { useEffect, useState } from 'react';
import { applyTheme, readStoredTheme, storeTheme, type ThemeMode } from './dayNight';
import './DayNightToggle.css';

/** Day/Night switch. Starts on Night unless browser storage holds "day". */
export function DayNightToggle() {
  const [mode, setMode] = useState<ThemeMode>(readStoredTheme);

  useEffect(() => {
    applyTheme(mode);
  }, [mode]);

  function choose(next: ThemeMode) {
    setMode(next);
    storeTheme(next);
  }

  return (
    <div className="day-night-toggle" role="group" aria-label="Colour theme">
      <button
        type="button"
        className="day-night-toggle__button"
        aria-pressed={mode === 'night'}
        onClick={() => choose('night')}
      >
        Night
      </button>
      <button
        type="button"
        className="day-night-toggle__button"
        aria-pressed={mode === 'day'}
        onClick={() => choose('day')}
      >
        Day
      </button>
    </div>
  );
}
