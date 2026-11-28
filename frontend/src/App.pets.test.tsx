import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import type { CheckResult, Design } from './api/types';

vi.mock('./api/client', () => ({
  getDesigns: vi.fn(),
  getDesign: vi.fn(),
  createDesign: vi.fn(),
  postChat: vi.fn(),
  setPets: vi.fn(),
  getCheckResult: vi.fn(),
}));

import { getCheckResult, getDesign, getDesigns, setPets } from './api/client';

function makeDesign(id: string, hasPets: boolean): Design {
  return {
    id,
    name: `Design ${id}`,
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ],
    structures: [],
    beds: [],
    plantPlacements: [],
    hasPets,
  } as Design;
}

function check(withWarning: boolean): CheckResult {
  return {
    beds: [],
    unknownPlantIds: [],
    plants: { fern: { commonName: 'Fern', botanicalName: 'Fernus' } },
    location: { lat: 0, lon: 0, fallback: false },
    warnings: withWarning
      ? [{ plantId: 'fern', kind: 'pet_unlisted', message: 'Pet safety unknown.', placementId: 'p', bedId: 'b' }]
      : [],
  };
}

const box = () => screen.getByRole('checkbox', { name: 'Pets' }) as HTMLInputElement;

async function loadA() {
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: 'a' } });
  await waitFor(() => expect(box().disabled).toBe(false));
  return select;
}

describe('App: pets toggle', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    vi.mocked(getDesigns).mockResolvedValue([
      { id: 'a', name: 'Design a', postcode: '2000' },
      { id: 'b', name: 'Design b', postcode: '2000' },
    ]);
    vi.mocked(getDesign).mockImplementation(async (id: string) => makeDesign(id, false));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('replaces the Design and refetches the Check_Result so the pet_unlisted warning appears and disappears', async () => {
    vi.mocked(getCheckResult).mockImplementation(async () =>
      check(vi.mocked(setPets).mock.calls.at(-1)?.[1] === true),
    );
    vi.mocked(setPets).mockImplementation(async (id: string, v: boolean) => makeDesign(id, v));

    await loadA();
    expect(screen.queryByText('Pet safety unknown.')).toBeNull();

    fireEvent.click(box());
    expect(await screen.findByText('Pet safety unknown.')).toBeTruthy();
    expect(setPets).toHaveBeenCalledWith('a', true);
    await waitFor(() => expect(box().checked).toBe(true));

    fireEvent.click(box());
    await waitFor(() => expect(screen.queryByText('Pet safety unknown.')).toBeNull());
    expect(box().checked).toBe(false);
  });

  it('discards a pets response for a different design', async () => {
    vi.mocked(getCheckResult).mockResolvedValue(check(false));
    let resolve!: (d: Design) => void;
    vi.mocked(setPets).mockReturnValue(new Promise<Design>((r) => (resolve = r)));

    const select = await loadA();
    fireEvent.click(box());
    await waitFor(() => expect(box().disabled).toBe(true));

    fireEvent.change(select, { target: { value: 'b' } });
    await waitFor(() => expect(vi.mocked(getDesign)).toHaveBeenCalledWith('b'));
    // Switching designs fetches for 'b' twice (design change, then the conversation reset re-tags it).
    await waitFor(() => expect(vi.mocked(getCheckResult).mock.calls.filter(([id]) => id === 'b')).toHaveLength(2));
    const checkCalls = vi.mocked(getCheckResult).mock.calls.length;

    resolve(makeDesign('a', true));
    await waitFor(() => expect(box().disabled).toBe(false));
    expect(box().checked).toBe(false);
    expect(select.value).toBe('b');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(vi.mocked(getCheckResult).mock.calls).toHaveLength(checkCalls);
  });
});
