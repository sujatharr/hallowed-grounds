import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from './App';
import { ApiError } from './api/errors';
import type { CheckResult, Design } from './api/types';

// Validates: Requirements 19.11, 19.12, 20.7, 20.8, 22.1, 22.2, 22.3, 22.4, 22.5

vi.mock('./api/client', () => ({
  getDesigns: vi.fn(),
  getDesign: vi.fn(),
  createDesign: vi.fn(),
  postChat: vi.fn(),
  setPets: vi.fn(),
  getCheckResult: vi.fn(),
  removeItem: vi.fn(),
  clearPlants: vi.fn(),
}));

import { clearPlants, getCheckResult, getDesign, getDesigns, removeItem } from './api/client';

function makeDesign(id: string, plantIds: string[]): Design {
  return {
    id,
    name: `Design ${id}`,
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [20, 0], [20, 10], [0, 10]],
    structures: [],
    beds: [{ id: 'b1', name: 'Herb Bed', surface: 'mulch', polygon: [[1, 1], [8, 1], [8, 8], [1, 8]] }],
    plantPlacements: plantIds.map((pid, i) => ({
      id: pid,
      plantId: 'lav',
      bedId: 'b1',
      position: [2 + i * 2, 3],
      spread: 1,
    })),
    hasPets: false,
  } as unknown as Design;
}

/** One scorch warning per remaining placement, so the Warnings_Panel mirrors the design. */
function checkFor(design: Design): CheckResult {
  return {
    beds: [],
    unknownPlantIds: [],
    // Each placement gets its own plant id so the grouped Warnings_Panel (req 2.9) keeps one row per placement.
    plants: Object.fromEntries(
      design.plantPlacements.map((p) => [`lav-${p.id}`, { commonName: 'Lavender', botanicalName: 'Lavandula' }]),
    ),
    location: { lat: 0, lon: 0, fallback: false },
    warnings: design.plantPlacements.map((p) => ({
      plantId: `lav-${p.id}`,
      kind: 'scorch',
      message: `Placement ${p.id} scorches.`,
      placementId: p.id,
      bedId: 'b1',
    })),
  } as unknown as CheckResult;
}

// getCheckResult is called with the design id only, so serve the latest design the mocks handed out.
let served: Record<string, Design>;

async function load(id = 'a') {
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: id } });
  await waitFor(() => expect(screen.getByText('Placement p1 scorches.')).toBeTruthy());
  return select;
}

function selectFirstPlant() {
  fireEvent.keyDown(screen.getAllByTestId('plant')[0], { key: 'Enter' });
}

const removeButton = () =>
  within(screen.getByTestId('selection-panel')).getByRole('button', { name: 'Remove' }) as HTMLButtonElement;

describe('App: removal and clearing', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    served = { a: makeDesign('a', ['p1', 'p2']), b: makeDesign('b', ['q1']) };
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

  it('removes a plant, then refreshes the Warnings_Panel with one new check and clears the Selection', async () => {
    vi.mocked(removeItem).mockImplementation(async (id: string, itemId: string) => {
      served[id] = makeDesign(id, ['p2']);
      expect(itemId).toBe('p1');
      return served[id];
    });
    await load();
    expect(screen.getByText('Placement p2 scorches.')).toBeTruthy();
    const checksBefore = vi.mocked(getCheckResult).mock.calls.length;

    selectFirstPlant();
    fireEvent.click(removeButton());

    await waitFor(() => expect(screen.queryByText('Placement p1 scorches.')).toBeNull());
    expect(screen.getByText('Placement p2 scorches.')).toBeTruthy();
    expect(removeItem).toHaveBeenCalledWith('a', 'p1');
    expect(vi.mocked(getCheckResult).mock.calls.length).toBe(checksBefore + 1);
    expect(screen.getAllByTestId('plant')).toHaveLength(1);
    expect(screen.queryByTestId('selection-panel')).toBeNull();
  });

  it('disables Remove while the request is in flight', async () => {
    let resolve!: (d: Design) => void;
    vi.mocked(removeItem).mockReturnValue(new Promise<Design>((r) => (resolve = r)));
    await load();
    selectFirstPlant();
    fireEvent.click(removeButton());
    await waitFor(() => expect(removeButton().disabled).toBe(true));
    fireEvent.click(removeButton());
    expect(removeItem).toHaveBeenCalledTimes(1);

    served.a = makeDesign('a', ['p2']);
    resolve(served.a);
    await waitFor(() => expect(screen.queryByText('Placement p1 scorches.')).toBeNull());
  });

  it('shows a plain error on failure and keeps the design, warnings and Selection', async () => {
    vi.mocked(removeItem).mockRejectedValue(new ApiError({ kind: 'network', message: 'The backend could not be reached.' }));
    await load();
    const checksBefore = vi.mocked(getCheckResult).mock.calls.length;
    selectFirstPlant();
    fireEvent.click(removeButton());

    expect((await screen.findAllByText('The backend could not be reached.')).length).toBeGreaterThan(0);
    expect(screen.getByText('Placement p1 scorches.')).toBeTruthy();
    expect(screen.getAllByTestId('plant')).toHaveLength(2);
    expect(screen.getByTestId('selection-panel')).toBeTruthy();
    expect(removeButton().disabled).toBe(false);
    expect(vi.mocked(getCheckResult).mock.calls.length).toBe(checksBefore);
  });

  it('discards a removal response when the design was switched in flight', async () => {
    let resolve!: (d: Design) => void;
    vi.mocked(removeItem).mockReturnValue(new Promise<Design>((r) => (resolve = r)));
    const select = await load('a');
    selectFirstPlant();
    fireEvent.click(removeButton());
    await waitFor(() => expect(removeItem).toHaveBeenCalled());

    fireEvent.change(select, { target: { value: 'b' } });
    await waitFor(() => expect(screen.getByText('Placement q1 scorches.')).toBeTruthy());
    const checks = vi.mocked(getCheckResult).mock.calls.length;

    resolve(makeDesign('a', ['p2']));
    await new Promise((r) => setTimeout(r, 20));
    expect(select.value).toBe('b');
    expect(screen.getByText('Placement q1 scorches.')).toBeTruthy();
    expect(screen.queryByText('Placement p2 scorches.')).toBeNull();
    expect(vi.mocked(getCheckResult).mock.calls).toHaveLength(checks);
  });

  it('discards a failure from a superseded removal request', async () => {
    let reject!: (e: unknown) => void;
    vi.mocked(removeItem).mockReturnValue(new Promise<Design>((_, r) => (reject = r)));
    const select = await load('a');
    selectFirstPlant();
    fireEvent.click(removeButton());
    await waitFor(() => expect(removeItem).toHaveBeenCalled());

    fireEvent.change(select, { target: { value: 'b' } });
    await waitFor(() => expect(screen.getByText('Placement q1 scorches.')).toBeTruthy());

    reject(new ApiError({ kind: 'network', message: 'Old failure.' }));
    await new Promise((r) => setTimeout(r, 20));
    expect(screen.queryByText('Old failure.')).toBeNull();
  });

  it('clears every plant after confirmation and refreshes warnings and plants once', async () => {
    vi.mocked(clearPlants).mockImplementation(async (id: string) => {
      served[id] = makeDesign(id, []);
      return served[id];
    });
    await load();
    expect(screen.getAllByText(/Lavender/).length).toBeGreaterThan(0);
    const checksBefore = vi.mocked(getCheckResult).mock.calls.length;

    fireEvent.click(screen.getByRole('button', { name: 'Clear plants' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog.textContent).toContain('Remove 2 plants?');
    expect(clearPlants).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Clear plants' }));

    await waitFor(() => expect(screen.queryByText('Placement p1 scorches.')).toBeNull());
    expect(clearPlants).toHaveBeenCalledWith('a');
    expect(screen.queryAllByTestId('plant')).toHaveLength(0);
    expect(screen.queryAllByText(/Lavender/)).toHaveLength(0);
    expect(vi.mocked(getCheckResult).mock.calls.length).toBe(checksBefore + 1);
    expect((screen.getByRole('button', { name: 'Clear plants' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('shows a plain error and keeps the design when clearing fails', async () => {
    vi.mocked(clearPlants).mockRejectedValue(new ApiError({ kind: 'network', message: 'The backend could not be reached.' }));
    await load();
    fireEvent.click(screen.getByRole('button', { name: 'Clear plants' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear plants' }));

    expect((await screen.findAllByText('The backend could not be reached.')).length).toBeGreaterThan(0);
    expect(screen.getAllByTestId('plant')).toHaveLength(2);
    expect(screen.getByText('Placement p1 scorches.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Clear plants' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('disables Clear plants while the request is in flight', async () => {
    let resolve!: (d: Design) => void;
    vi.mocked(clearPlants).mockReturnValue(new Promise<Design>((r) => (resolve = r)));
    await load();
    fireEvent.click(screen.getByRole('button', { name: 'Clear plants' }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear plants' }));
    await waitFor(() =>
      expect((screen.getByRole('button', { name: 'Clear plants' }) as HTMLButtonElement).disabled).toBe(true),
    );
    served.a = makeDesign('a', []);
    resolve(served.a);
    // Compare the count, not the node array: a failed retry would make chai walk React's internals and warn.
    await waitFor(() => expect(screen.queryAllByTestId('plant').length).toBe(0));
  });
});
