// Bug condition exploration (plan-visuals-polish task 1). Fails on unfixed code: rows repeat.
// Validates: Requirements 1.9, 3.11
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { CheckResult, Design, DesignSummary, Warning } from './api/types';

vi.mock('./api/client', () => ({
  getDesigns: vi.fn(),
  getDesign: vi.fn(),
  createDesign: vi.fn(),
  postChat: vi.fn(),
  setPets: vi.fn(),
  getCheckResult: vi.fn(),
  removeItem: vi.fn(),
  clearPlants: vi.fn(),
  arrangeBed: vi.fn(),
}));

import { arrangeBed, getCheckResult, getDesign, getDesigns } from './api/client';
import { App } from './App';

const summaries: DesignSummary[] = [{ id: 'd1', name: 'Back Yard', postcode: '2000' }];

const makeDesign = (x: number): Design => ({
  id: 'd1',
  name: 'Design d1',
  postcode: '2000',
  northAngle: 0,
  lotBoundary: [
    [0, 0],
    [20, 0],
    [20, 10],
    [0, 10],
  ],
  structures: [],
  beds: [
    {
      id: 'bed1',
      name: 'Bed one',
      surface: 'mulch',
      polygon: [
        [2, 2],
        [8, 2],
        [8, 6],
        [2, 6],
      ],
    },
  ],
  plantPlacements: [{ id: 'p1', plantId: 'fern', bedId: 'bed1', position: [x, 3], spread: 1 }],
});

const same = (placementId: string): Warning => ({
  plantId: 'fern',
  kind: 'scorch',
  message: 'Too hot here',
  placementId,
  bedId: 'bed1',
});
const dim: Warning = { plantId: 'fern', kind: 'sulk', message: 'Too dim here', placementId: 'p4', bedId: 'bed1' };

let warnings: Warning[];
const checkNow = (): CheckResult => ({
  beds: [],
  unknownPlantIds: [],
  plants: { fern: { commonName: 'Fern', botanicalName: 'Fernus' } },
  location: { lat: 0, lon: 0, fallback: false },
  warnings,
});

async function load() {
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: 'd1' } });
  await waitFor(() => expect(screen.getAllByTestId('plant').length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.queryByText('Checking the design…')).toBeNull());
}

const rows = () => Array.from(document.querySelectorAll('li.warnings-panel__warning'));

describe('App grouped warnings', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    warnings = [same('p1'), same('p2'), same('p3'), dim];
    vi.mocked(getDesigns).mockResolvedValue(summaries);
    vi.mocked(getDesign).mockImplementation(async () => makeDesign(3));
    vi.mocked(getCheckResult).mockImplementation(async () => checkNow());
  });
  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('shows two rows (one with × 3) while the badge shows the raw count 4', async () => {
    await load();
    await screen.findByText('Too dim here');
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('× 3');
    expect(rows()[1].textContent).not.toContain('×');
    expect(document.querySelector('.warnings-panel .panel-header__count')?.textContent).toBe('4');
  });

  it('announces the raw count (4 warnings) when the collapsed panel reopens', async () => {
    warnings = [dim];
    await load();
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Warnings' }));
    warnings = [same('p1'), same('p2'), same('p3'), dim];
    vi.mocked(arrangeBed).mockResolvedValueOnce(makeDesign(4));
    const before = vi.mocked(getCheckResult).mock.calls.length;
    fireEvent.keyDown(screen.getByRole('button', { name: /Bed one/ }), { key: 'Enter' });
    fireEvent.click(within(screen.getByTestId('selection-panel')).getByRole('button', { name: 'Tidy bed' }));
    await waitFor(() => expect(vi.mocked(getCheckResult).mock.calls.length).toBe(before + 1));
    await waitFor(() =>
      expect(document.querySelector('.app-layout__sr-only')?.textContent).toBe('Warnings panel reopened: 4 warnings'),
    );
    expect(rows()).toHaveLength(2);
    expect(rows()[0].textContent).toContain('× 3');
  });
});
