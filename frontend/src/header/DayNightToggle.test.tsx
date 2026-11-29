import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { DayNightToggle } from './DayNightToggle';
import { Header } from './Header';
import { PlanView } from '../plan/PlanView';
import { THEME_STORAGE_KEY } from './dayNight';
import type { CheckResult, Design } from '../api/types';

// Validates: Requirements 26.1, 26.2, 26.3, 26.5, 26.6

const night = () => screen.getByRole('button', { name: 'Night' });
const day = () => screen.getByRole('button', { name: 'Day' });
const theme = () => document.documentElement.getAttribute('data-theme');

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.removeAttribute('data-theme');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('DayNightToggle', () => {
  it('starts on Night when nothing is stored (26.1, 26.6)', () => {
    render(<DayNightToggle />);
    expect(night().getAttribute('aria-pressed')).toBe('true');
    expect(day().getAttribute('aria-pressed')).toBe('false');
    expect(theme()).toBe('night');
  });

  it('switches to Day, applies the day theme and stores the choice (26.2, 26.5)', () => {
    render(<DayNightToggle />);
    fireEvent.click(day());
    expect(day().getAttribute('aria-pressed')).toBe('true');
    expect(night().getAttribute('aria-pressed')).toBe('false');
    expect(theme()).toBe('day');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('day');
  });

  it('switches back to Night and stores it', () => {
    render(<DayNightToggle />);
    fireEvent.click(day());
    fireEvent.click(night());
    expect(theme()).toBe('night');
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe('night');
  });

  it('restores Day from storage on a fresh mount (26.5)', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'day');
    render(<DayNightToggle />);
    expect(day().getAttribute('aria-pressed')).toBe('true');
    expect(theme()).toBe('day');
  });

  it('restores Night from storage (26.5)', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'night');
    render(<DayNightToggle />);
    expect(night().getAttribute('aria-pressed')).toBe('true');
    expect(theme()).toBe('night');
  });

  it('falls back to Night for an unrecognised stored value (26.6)', () => {
    window.localStorage.setItem(THEME_STORAGE_KEY, 'dusk');
    render(<DayNightToggle />);
    expect(theme()).toBe('night');
  });

  it('still switches when storage throws', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    render(<DayNightToggle />);
    expect(theme()).toBe('night');
    fireEvent.click(day());
    expect(theme()).toBe('day');
  });

  it('is shown in the Header', () => {
    render(
      <Header
        summaries={[]}
        selectedId={null}
        loading={false}
        error={null}
        onSelect={() => {}}
        onCreated={() => {}}
        design={null}
        onSetPets={async () => {}}
      />,
    );
    expect(screen.getByRole('group', { name: 'Colour theme' })).toBeTruthy();
  });
});

describe('Day palette in the Theme_File (26.2)', () => {
  const css = readFileSync(resolve(__dirname, '../styles/theme.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const block = /:root\[data-theme='day'\]\s*\{([^}]*)\}/.exec(css);

  it('has a day block that only sets colour and fog custom properties', () => {
    expect(block).not.toBeNull();
    const decls = block![1]
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => d.split(':')[0].trim());
    expect(decls.length).toBeGreaterThan(10);
    for (const name of decls) {
      expect(name === 'color-scheme' || /^--(color|fog)-/.test(name)).toBe(true);
    }
  });

  it('only redefines variables that Night defines', () => {
    const night = /:root\s*\{([^}]*)\}/.exec(css)![1];
    const names = [...block![1].matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]);
    for (const n of names) expect(night).toContain(`${n}:`);
  });

  it('keeps the base text on panel at 4.5:1 or better', () => {
    const get = (n: string) => new RegExp(`${n}:\\s*(#[0-9a-f]{6})`, 'i').exec(block![1])![1];
    const lum = (hex: string) => {
      const c = [1, 3, 5].map((i) => {
        const v = parseInt(hex.slice(i, i + 2), 16) / 255;
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    };
    const ratio = (a: string, b: string) => {
      const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
      return (hi + 0.05) / (lo + 0.05);
    };
    expect(ratio(get('--color-text'), get('--color-panel'))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(get('--color-text-muted'), get('--color-panel'))).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Effects and Legend are the same in Day (26.3)', () => {
  const design = {
    id: 'd1',
    name: 'Yard',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [20, 0], [20, 15], [0, 15]],
    structures: [],
    beds: [{ id: 'b1', name: 'Bed', surface: 'mulch', polygon: [[1, 1], [8, 1], [8, 8], [1, 8]] }],
    plantPlacements: [{ id: 'p1', plantId: 'lav', bedId: 'b1', position: [3, 3], spread: 1 }],
  } as unknown as Design;
  const check = {
    beds: [],
    warnings: [
      { plantId: 'lav', kind: 'scorch', message: 'm1', placementId: 'p1', bedId: 'b1' },
      { plantId: 'lav', kind: 'pet_toxic', message: 'm2', placementId: 'p1', bedId: 'b1' },
    ],
    unknownPlantIds: [],
    plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
    location: {},
  } as unknown as CheckResult;

  function snapshot() {
    const { container, unmount } = render(<PlanView design={design} checkResult={check} />);
    const out = {
      legend: container.querySelector('.plan-view__legend')?.innerHTML,
      skull: screen.queryAllByRole('img', { name: 'toxic to pets' }).length,
      html: container.innerHTML,
    };
    unmount();
    return out;
  }

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });

  it('renders identical markup, Legend entries and effects in Day and Night', () => {
    document.documentElement.setAttribute('data-theme', 'night');
    const n = snapshot();
    document.documentElement.setAttribute('data-theme', 'day');
    const d = snapshot();
    expect(n.legend).toContain('legend-effect-skull');
    expect(n.skull).toBe(1);
    expect(d.legend).toBe(n.legend);
    expect(d.skull).toBe(n.skull);
    expect(d.html).toBe(n.html);
  });
});
