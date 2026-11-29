import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from './App';
import { PANEL_STORAGE_KEY } from './plants/panelStorage';
import type { CheckResult, Design, Warning } from './api/types';

// Validates: Requirements 12.13, 13.2, 13.3, 13.5, 13.7, 13.8, 14.2, 14.4, 14.5, 14.6, 14.8, 14.10, 14.11, 17.1, 17.2, 17.9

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

import { arrangeBed, getCheckResult, getDesign, getDesigns, postChat } from './api/client';

function makeDesign(id: string, x: number): Design {
  return {
    id,
    name: `Design ${id}`,
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [20, 0], [20, 10], [0, 10]],
    structures: [],
    beds: [{ id: 'b1', name: 'Herb Bed', surface: 'mulch', polygon: [[1, 1], [8, 1], [8, 8], [1, 8]] }],
    plantPlacements: [{ id: 'p1', plantId: 'lav', bedId: 'b1', position: [x, 3], spread: 1 }],
    hasPets: false,
  } as unknown as Design;
}

const warn = (placementId: string, kind: Warning['kind']): Warning => ({
  placementId,
  plantId: 'lav',
  kind,
  message: `${kind} on ${placementId}`,
  bedId: 'b1',
});

// What the next Check_Result carries, per design id.
let warningsFor: Record<string, Warning[]>;
let served: Record<string, Design>;
let shift = 0;

function checkFor(id: string): CheckResult {
  return {
    beds: [],
    unknownPlantIds: [],
    plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
    location: { lat: 0, lon: 0, fallback: false },
    warnings: warningsFor[id] ?? [],
  } as unknown as CheckResult;
}

async function load(id = 'a') {
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: id } });
  await waitFor(() => expect(screen.getAllByTestId('plant').length).toBeGreaterThan(0));
  await waitFor(() => expect(screen.queryByText('Checking the design…')).toBeNull());
  await waitFor(() => expect(vi.mocked(getCheckResult)).toHaveBeenCalledWith(id));
  return select;
}

const toggle = (name: string) => screen.getByRole('button', { name: `Toggle ${name}` });
const body = (id: string) => document.getElementById(id) as HTMLElement;
const countIn = (title: string) =>
  within(screen.getByRole('region', { name: title })).getByTestId('panel-item-count').textContent;
const liveText = () =>
  Array.from(document.querySelectorAll('.app-layout__sr-only')).map((e) => e.textContent).join('');

/** Moves the plant so the design is new, which makes the App fetch a Check_Result for the same design. */
async function recheck(id: string, warnings: Warning[]) {
  warningsFor[id] = warnings;
  served[id] = makeDesign(id, 2 + ++shift);
  vi.mocked(arrangeBed).mockResolvedValueOnce(served[id]);
  const before = vi.mocked(getCheckResult).mock.calls.length;
  fireEvent.keyDown(screen.getByRole('button', { name: /Herb Bed/ }), { key: 'Enter' });
  const tidy = within(screen.getByTestId('selection-panel')).getByRole('button', { name: 'Tidy bed' });
  tidy.focus();
  fireEvent.click(tidy);
  await waitFor(() => expect(vi.mocked(getCheckResult).mock.calls.length).toBe(before + 1));
  await waitFor(() => expect((tidy as HTMLButtonElement).disabled).toBe(false));
  await new Promise((r) => setTimeout(r, 10));
  return tidy;
}

const stored = () => JSON.parse(window.localStorage.getItem(PANEL_STORAGE_KEY) ?? 'null');

describe('App: collapsible panels', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    warningsFor = { a: [warn('p1', 'scorch')], b: [warn('p1', 'sulk')] };
    served = { a: makeDesign('a', 2), b: makeDesign('b', 3) };
    shift = 0;
    vi.mocked(getDesigns).mockResolvedValue([
      { id: 'a', name: 'Design a', postcode: '2000' },
      { id: 'b', name: 'Design b', postcode: '2000' },
    ]);
    vi.mocked(getDesign).mockImplementation(async (id: string) => served[id]);
    vi.mocked(getCheckResult).mockImplementation(async (id: string) => checkFor(id));
  });

  afterEach(() => {
    cleanup();
    window.localStorage.clear();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it.each([
    ['Chat', 'chat-panel-body'],
    ['Warnings', 'warnings-panel-body'],
    ['Shopping list', 'shopping-panel-body'],
  ])('%s collapses and expands with aria-expanded, aria-controls and no tab stops while hidden', async (title, bodyId) => {
    await load();
    const btn = toggle(title);
    expect(btn.tagName).toBe('BUTTON');
    expect(btn.getAttribute('aria-controls')).toBe(bodyId);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(body(bodyId).hidden).toBe(false);
    expect(body(bodyId).hasAttribute('inert')).toBe(false);

    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('false');
    expect(body(bodyId).hidden).toBe(true);
    expect(body(bodyId).hasAttribute('inert')).toBe(true);

    fireEvent.click(btn);
    expect(btn.getAttribute('aria-expanded')).toBe('true');
    expect(body(bodyId).hidden).toBe(false);
    expect(body(bodyId).hasAttribute('inert')).toBe(false);
  });

  it('shows the item count of Warnings and Shopping list while they are collapsed', async () => {
    await load();
    fireEvent.click(toggle('Warnings'));
    fireEvent.click(toggle('Shopping list'));
    expect(body('warnings-panel-body').hidden).toBe(true);
    expect(countIn('Warnings')).toBe('1');
    expect(countIn('Shopping list')).toBe('1');
  });

  it('keeps the chat draft and conversation through a collapse', async () => {
    vi.mocked(postChat).mockResolvedValue({ reply: 'Hello there', design: null, toolCalls: [] } as never);
    await load();
    const input = () => document.getElementById('chat-input') as HTMLInputElement;
    fireEvent.change(input(), { target: { value: 'first' } });
    fireEvent.submit(input().form!);
    await screen.findByText('Hello there');
    fireEvent.change(input(), { target: { value: 'my draft' } });

    fireEvent.click(toggle('Chat'));
    expect(body('chat-panel-body').hidden).toBe(true);
    fireEvent.click(toggle('Chat'));

    expect(input().value).toBe('my draft');
    expect(screen.getByText('Hello there')).toBeTruthy();
    expect(screen.getByText('first')).toBeTruthy();
  });

  it('reopens a collapsed Warnings panel only for a new (placementId, kind) pair, and announces it without moving focus', async () => {
    await load();
    fireEvent.click(toggle('Warnings'));

    // Same pair, reordered with an extra repeat of an existing pair: stays collapsed.
    let tidy = await recheck('a', [warn('p1', 'scorch'), warn('p1', 'scorch')]);
    expect(toggle('Warnings').getAttribute('aria-expanded')).toBe('false');
    expect(countIn('Warnings')).toBe('2');
    expect(liveText()).toBe('');

    // Lower count: stays collapsed.
    tidy = await recheck('a', []);
    expect(toggle('Warnings').getAttribute('aria-expanded')).toBe('false');

    // Re-adding the first pair after an empty result is a new pair relative to the previous result.
    tidy = await recheck('a', [warn('p1', 'scorch'), warn('p1', 'sulk')]);
    expect(toggle('Warnings').getAttribute('aria-expanded')).toBe('true');
    expect(liveText()).toBe('Warnings panel reopened: 2 warnings');
    expect(document.activeElement).toBe(tidy);
    expect(stored().warnings).toBe(true);
  });

  it('does not reopen for a reordered result', async () => {
    warningsFor.a = [warn('p1', 'scorch'), warn('p2', 'sulk')];
    await load();
    fireEvent.click(toggle('Warnings'));
    await recheck('a', [warn('p2', 'sulk'), warn('p1', 'scorch')]);
    expect(toggle('Warnings').getAttribute('aria-expanded')).toBe('false');
    expect(liveText()).toBe('');
  });

  it('does not reopen on the first result after a design switch, and leaves panel state alone', async () => {
    const select = await load('a');
    fireEvent.click(toggle('Warnings'));
    fireEvent.click(toggle('Chat'));
    const before = window.localStorage.getItem(PANEL_STORAGE_KEY);

    fireEvent.change(select, { target: { value: 'b' } });
    await waitFor(() => expect(vi.mocked(getCheckResult)).toHaveBeenCalledWith('b'));
    await new Promise((r) => setTimeout(r, 20));

    expect(toggle('Warnings').getAttribute('aria-expanded')).toBe('false');
    expect(toggle('Chat').getAttribute('aria-expanded')).toBe('false');
    expect(toggle('Shopping list').getAttribute('aria-expanded')).toBe('true');
    expect(liveText()).toBe('');
    expect(window.localStorage.getItem(PANEL_STORAGE_KEY)).toBe(before);
  });

  it('never reopens the Shopping list or Chat panel when the result changes', async () => {
    await load();
    fireEvent.click(toggle('Shopping list'));
    fireEvent.click(toggle('Chat'));
    fireEvent.click(toggle('Warnings'));
    await recheck('a', [warn('p1', 'scorch'), warn('p9', 'crowding')]);
    expect(toggle('Warnings').getAttribute('aria-expanded')).toBe('true');
    expect(toggle('Shopping list').getAttribute('aria-expanded')).toBe('false');
    expect(toggle('Chat').getAttribute('aria-expanded')).toBe('false');
  });

  it('writes state under the storage key, and reads it on load', async () => {
    await load();
    expect(stored()).toEqual({ chat: true, warnings: true, shopping: true });
    fireEvent.click(toggle('Shopping list'));
    expect(stored()).toEqual({ chat: true, warnings: true, shopping: false });
    cleanup();

    window.localStorage.setItem(PANEL_STORAGE_KEY, JSON.stringify({ chat: false, warnings: true, shopping: false }));
    render(<App />);
    await screen.findByLabelText('Design');
    expect(toggle('Chat').getAttribute('aria-expanded')).toBe('false');
    expect(toggle('Warnings').getAttribute('aria-expanded')).toBe('true');
    expect(toggle('Shopping list').getAttribute('aria-expanded')).toBe('false');
  });
});
