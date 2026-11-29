import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from './App';
import { ApiError } from './api/errors';
import { DOES_NOT_FIT_MESSAGE } from './api/errorMessage';
import type { CheckResult, Design } from './api/types';

// Validates: Requirements 11.1, 11.2, 11.3, 11.4, 11.5, 11.6, 11.7, 11.8, 11.11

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

function makeDesign(id: string, plantXs: number[], withEmptyBed = false): Design {
  return {
    id,
    name: `Design ${id}`,
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [20, 0], [20, 10], [0, 10]],
    structures: [{ id: 's1', type: 'house', name: 'House', polygon: [[12, 1], [18, 1], [18, 6], [12, 6]] }],
    beds: [
      { id: 'b1', name: 'Herb Bed', surface: 'mulch', polygon: [[1, 1], [8, 1], [8, 8], [1, 8]] },
      ...(withEmptyBed
        ? [{ id: 'b2', name: 'Empty Bed', surface: 'mulch', polygon: [[9, 1], [11, 1], [11, 3], [9, 3]] }]
        : []),
    ],
    plantPlacements: plantXs.map((x, i) => ({
      id: `p${i + 1}`,
      plantId: 'lav',
      bedId: 'b1',
      position: [x, 3],
      spread: 1,
    })),
    hasPets: false,
  } as unknown as Design;
}

function checkFor(design: Design): CheckResult {
  return {
    beds: [],
    unknownPlantIds: [],
    plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
    location: { lat: 0, lon: 0, fallback: false },
    warnings: [],
    // The design id keeps each result distinct; the panel does not read it.
    designId: design.id,
  } as unknown as CheckResult;
}

let served: Record<string, Design>;

async function load(id = 'a') {
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: id } });
  await waitFor(() => expect(screen.getAllByTestId('plant').length).toBeGreaterThan(0));
  return select;
}

function selectByLabel(label: string) {
  fireEvent.keyDown(screen.getByRole('button', { name: new RegExp(label) }), { key: 'Enter' });
}

const panel = () => screen.queryByTestId('selection-panel');
const tidy = () =>
  within(screen.getByTestId('selection-panel')).getByRole('button', { name: 'Tidy bed' }) as HTMLButtonElement;
const selectBed = (name = 'Herb Bed') => selectByLabel(name);

describe('App: Tidy bed button', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    served = { a: makeDesign('a', [2, 4], true), b: makeDesign('b', [3]) };
    vi.mocked(getDesigns).mockResolvedValue([
      { id: 'a', name: 'Design a', postcode: '2000' },
      { id: 'b', name: 'Design b', postcode: '2000' },
    ]);
    vi.mocked(getDesign).mockImplementation(async (id: string) => served[id]);
    vi.mocked(getCheckResult).mockImplementation(async (id: string) => checkFor(served[id]));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('shows the button for a bed only, not for a plant or a structure', async () => {
    await load();
    expect(panel()).toBeNull();

    selectBed();
    expect(tidy().textContent).toBe('Tidy bed');

    fireEvent.keyDown(screen.getAllByTestId('plant')[0], { key: 'Enter' });
    expect(panel()).toBeTruthy();
    expect(within(panel()!).queryByRole('button', { name: 'Tidy bed' })).toBeNull();

    selectByLabel('House');
    expect(panel()).toBeTruthy();
    expect(within(panel()!).queryByRole('button', { name: 'Tidy bed' })).toBeNull();
  });

  it('disables the button for a bed with no plants', async () => {
    await load();
    selectBed('Empty Bed');
    expect(tidy().disabled).toBe(true);
    fireEvent.click(tidy());
    expect(arrangeBed).not.toHaveBeenCalled();
  });

  it('sends the request with ids only, disables the button in flight, then replaces the design and keeps the bed selected', async () => {
    let resolve!: (d: Design) => void;
    vi.mocked(arrangeBed).mockReturnValue(new Promise<Design>((r) => (resolve = r)));
    await load();
    selectBed();
    expect(tidy().disabled).toBe(false);
    const checksBefore = vi.mocked(getCheckResult).mock.calls.length;

    fireEvent.click(tidy());
    await waitFor(() => expect(tidy().disabled).toBe(true));
    fireEvent.click(tidy());
    expect(arrangeBed).toHaveBeenCalledTimes(1);
    expect(arrangeBed).toHaveBeenCalledWith('a', 'b1');

    served.a = makeDesign('a', [1.5, 3.5], true);
    resolve(served.a);

    await waitFor(() => expect(vi.mocked(getCheckResult).mock.calls.length).toBe(checksBefore + 1));
    await waitFor(() => expect(tidy().disabled).toBe(false));
    expect(within(panel()!).getByText('Herb Bed')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('shows the does_not_fit message with the bed name and leaves the design unchanged', async () => {
    vi.mocked(arrangeBed).mockRejectedValue(
      new ApiError({ kind: 'http_error', status: 409, message: DOES_NOT_FIT_MESSAGE }),
    );
    await load();
    const checksBefore = vi.mocked(getCheckResult).mock.calls.length;
    selectBed();
    fireEvent.click(tidy());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('The plants in Herb Bed do not fit in rows. Nothing was moved.');
    expect(screen.getAllByTestId('plant').length).toBe(2);
    expect(vi.mocked(getCheckResult).mock.calls.length).toBe(checksBefore);
    expect(tidy().disabled).toBe(false);
  });

  it('shows a plain message for another failure and leaves the design unchanged', async () => {
    vi.mocked(arrangeBed).mockRejectedValue(
      new ApiError({ kind: 'network', message: 'The backend could not be reached.' }),
    );
    await load();
    selectBed();
    fireEvent.click(tidy());

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('The backend could not be reached.');
    expect(screen.getAllByTestId('plant').length).toBe(2);
    expect(tidy().disabled).toBe(false);
  });

  it('discards a response and a failure that arrive after a design switch', async () => {
    let resolve!: (d: Design) => void;
    vi.mocked(arrangeBed).mockReturnValueOnce(new Promise<Design>((r) => (resolve = r)));
    const select = await load('a');
    selectBed();
    fireEvent.click(tidy());
    await waitFor(() => expect(arrangeBed).toHaveBeenCalled());

    fireEvent.change(select, { target: { value: 'b' } });
    await waitFor(() => expect(screen.getAllByTestId('plant').length).toBe(1));
    const checks = vi.mocked(getCheckResult).mock.calls.length;

    resolve(makeDesign('a', [1.5, 3.5], true));
    await new Promise((r) => setTimeout(r, 20));
    expect(select.value).toBe('b');
    expect(screen.getAllByTestId('plant').length).toBe(1);
    expect(vi.mocked(getCheckResult).mock.calls).toHaveLength(checks);

    // A late failure for the old design shows nothing.
    let reject!: (e: unknown) => void;
    vi.mocked(arrangeBed).mockReturnValueOnce(new Promise<Design>((_, r) => (reject = r)));
    fireEvent.change(select, { target: { value: 'a' } });
    await waitFor(() => expect(screen.getAllByTestId('plant').length).toBe(2));
    selectBed();
    fireEvent.click(tidy());
    await waitFor(() => expect(arrangeBed).toHaveBeenCalledTimes(2));
    fireEvent.change(select, { target: { value: 'b' } });
    await waitFor(() => expect(screen.getAllByTestId('plant').length).toBe(1));
    reject(new ApiError({ kind: 'http_error', status: 409, message: DOES_NOT_FIT_MESSAGE }));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
