import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from './App';
import { ApiError } from './api/errors';
import type { CheckResult, Design } from './api/types';

// Validates: Requirements 18.1, 18.2, 18.3, 18.4, 18.5, 18.6, 18.7, 18.8, 21.7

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
  setLouvres: vi.fn(),
}));

import * as client from './api/client';
import { getCheckResult, getDesign, getDesigns } from './api/client';

const setLouvres = (client as unknown as { setLouvres: ReturnType<typeof vi.fn> }).setLouvres;

type RoofSpec = { id: string; name: string; state?: 'open' | 'closed' };

function makeDesign(id: string, roofs: RoofSpec[]): Design {
  return {
    id,
    name: `Design ${id}`,
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [20, 0], [20, 10], [0, 10]],
    structures: [
      { id: 'h1', type: 'house', name: 'House', polygon: [[12, 1], [18, 1], [18, 4], [12, 4]] },
      ...roofs.map((r, i) => ({
        id: r.id,
        type: 'louvred_roof',
        name: r.name,
        polygon: [[1 + i * 4, 6], [4 + i * 4, 6], [4 + i * 4, 9], [1 + i * 4, 9]],
        ...(r.state ? { louvreState: r.state } : {}),
      })),
    ],
    beds: [],
    plantPlacements: [],
    hasPets: false,
  } as unknown as Design;
}

const CHECK = {
  beds: [],
  unknownPlantIds: [],
  plants: {},
  location: { lat: 0, lon: 0, fallback: false },
  warnings: [],
} as unknown as CheckResult;

let served: Record<string, Design>;

async function load(id = 'a') {
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: id } });
  await waitFor(() => expect(vi.mocked(getDesign)).toHaveBeenCalledWith(id));
  await screen.findByTestId('season-toggle');
  return select;
}

const pill = (name: RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const queryPills = () => screen.queryAllByTestId('louvre-pill');

describe('App: louvre pills', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    served = {
      a: makeDesign('a', [
        { id: 'r1', name: 'Pergola', state: 'closed' },
        { id: 'r2', name: 'Terrace Roof' },
      ]),
      b: makeDesign('b', []),
    };
    vi.mocked(getDesigns).mockResolvedValue([
      { id: 'a', name: 'Design a', postcode: '2000' },
      { id: 'b', name: 'Design b', postcode: '2000' },
    ]);
    vi.mocked(getDesign).mockImplementation(async (id: string) => served[id]);
    vi.mocked(getCheckResult).mockResolvedValue(CHECK);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('shows one pill per louvred roof with its name and the action that switches its state (18.1)', async () => {
    await load();
    const pills = queryPills();
    expect(pills).toHaveLength(2);
    // A closed roof offers Open; a roof with no state counts as open and offers Close.
    expect(pills[0].textContent).toContain('Pergola');
    expect(pills[0].textContent).toContain('Open');
    expect(pills[1].textContent).toContain('Terrace Roof');
    expect(pills[1].textContent).toContain('Close');
  });

  it('shows no louvre pill when the design has no louvred roof (18.2)', async () => {
    await load('b');
    expect(queryPills()).toHaveLength(0);
  });

  it('is a native button reachable by keyboard whose accessible name includes the current state (18.8)', async () => {
    await load();
    const closed = pill(/Pergola/);
    expect(closed.tagName).toBe('BUTTON');
    expect(closed.getAttribute('type')).toBe('button');
    expect(closed.getAttribute('tabindex')).not.toBe('-1');
    expect(closed.getAttribute('aria-label') ?? closed.textContent).toMatch(/closed/i);
    const open = pill(/Terrace Roof/);
    expect(open.getAttribute('aria-label') ?? open.textContent).toMatch(/\bopen\b/i);
    closed.focus();
    expect(document.activeElement).toBe(closed);
  });

  it('keeps the pills in the controls area, outside the drawing, next to the season pills (18.7, 21.7)', async () => {
    await load();
    const first = queryPills()[0];
    expect(first.closest('svg')).toBeNull();
    const controls = first.closest('[data-testid="louvre-pills"]');
    expect(controls).not.toBeNull();
    expect(controls!.closest('svg')).toBeNull();
    expect(screen.getAllByTestId('louvre-pills')).toHaveLength(1);
    expect(within(controls as HTMLElement).getAllByTestId('louvre-pill')).toHaveLength(2);
  });

  it('calls the louvres route with the opposite state and replaces the design and refreshes the check (18.3, 18.4)', async () => {
    setLouvres.mockImplementation(async () => {
      served.a = makeDesign('a', [
        { id: 'r1', name: 'Pergola', state: 'open' },
        { id: 'r2', name: 'Terrace Roof' },
      ]);
      return served.a;
    });
    await load();
    const checksBefore = vi.mocked(getCheckResult).mock.calls.length;

    fireEvent.click(pill(/Pergola/));
    expect(setLouvres).toHaveBeenCalledWith('a', 'r1', 'open');
    await waitFor(() => expect(vi.mocked(getCheckResult).mock.calls.length).toBe(checksBefore + 1));
    await waitFor(() => expect(queryPills()[0].textContent).toContain('Close'));
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(pill(/Terrace Roof/));
    expect(setLouvres).toHaveBeenLastCalledWith('a', 'r2', 'closed');
  });

  it('disables only the pill whose call is in flight and sends one request (18.6)', async () => {
    let resolve!: (d: Design) => void;
    setLouvres.mockReturnValue(new Promise<Design>((r) => (resolve = r)));
    await load();

    fireEvent.click(pill(/Pergola/));
    await waitFor(() => expect(pill(/Pergola/).disabled).toBe(true));
    fireEvent.click(pill(/Pergola/));
    expect(setLouvres).toHaveBeenCalledTimes(1);
    expect(pill(/Terrace Roof/).disabled).toBe(false);

    resolve(makeDesign('a', [{ id: 'r1', name: 'Pergola', state: 'open' }, { id: 'r2', name: 'Terrace Roof' }]));
    await waitFor(() => expect(pill(/Pergola/).disabled).toBe(false));
  });

  it('keeps the previous design and shows the error near the controls when the call fails (18.5)', async () => {
    setLouvres.mockRejectedValue(
      new ApiError({ kind: 'http_error', status: 409, message: 'That item is not a louvred roof.' }),
    );
    await load();
    const checksBefore = vi.mocked(getCheckResult).mock.calls.length;

    fireEvent.click(pill(/Pergola/));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('That item is not a louvred roof.');
    expect(alert.closest('svg')).toBeNull();
    expect(queryPills()[0].textContent).toContain('Open'); // still closed, so it still offers Open
    expect(vi.mocked(getCheckResult).mock.calls.length).toBe(checksBefore);
    expect(pill(/Pergola/).disabled).toBe(false);
  });

  it('shows a plain network failure message and leaves the design unchanged (18.5)', async () => {
    setLouvres.mockRejectedValue(new ApiError({ kind: 'network', message: 'The backend could not be reached.' }));
    await load();
    fireEvent.click(pill(/Terrace Roof/));
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toBe('The backend could not be reached.');
    expect(queryPills()[1].textContent).toContain('Close');
  });

  it('discards a response that arrives after a design switch (conversation and design staleness)', async () => {
    let resolve!: (d: Design) => void;
    setLouvres.mockReturnValueOnce(new Promise<Design>((r) => (resolve = r)));
    const select = await load('a');
    fireEvent.click(pill(/Pergola/));
    await waitFor(() => expect(setLouvres).toHaveBeenCalled());

    fireEvent.change(select, { target: { value: 'b' } });
    await waitFor(() => expect(queryPills()).toHaveLength(0));
    const checks = vi.mocked(getCheckResult).mock.calls.length;

    resolve(makeDesign('a', [{ id: 'r1', name: 'Pergola', state: 'open' }, { id: 'r2', name: 'Terrace Roof' }]));
    await new Promise((r) => setTimeout(r, 20));
    expect(select.value).toBe('b');
    expect(queryPills()).toHaveLength(0);
    expect(vi.mocked(getCheckResult).mock.calls).toHaveLength(checks);
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
