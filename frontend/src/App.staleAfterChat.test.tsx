// Diagnostic test for hypothesis B (haunted-ui, Requirement 23.1): a chat request is in flight
// while the Conversation_Counter changes (design switch, then back to the same design).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import type { ChatResponse, CheckResult, Design } from './api/types';

vi.mock('./api/client', () => ({
  getDesigns: vi.fn(),
  getDesign: vi.fn(),
  createDesign: vi.fn(),
  postChat: vi.fn(),
  setPets: vi.fn(),
  getCheckResult: vi.fn(),
}));

import { getCheckResult, getDesign, getDesigns, postChat } from './api/client';

function makeDesign(id: string, bedName: string): Design {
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
    beds: [
      {
        id: `${id}-bed`,
        name: bedName,
        surface: 'mulch',
        polygon: [
          [2, 2],
          [6, 2],
          [6, 5],
        ],
      },
    ],
    plantPlacements: [],
  };
}

const check = (withWarning: boolean): CheckResult => ({
  beds: [],
  unknownPlantIds: [],
  plants: { fern: { commonName: 'Fern', botanicalName: 'Fernus' } },
  location: { lat: 0, lon: 0, fallback: false },
  warnings: withWarning
    ? [{ plantId: 'fern', kind: 'pet_unlisted', message: 'Pet safety unknown.', placementId: 'p', bedId: 'b' }]
    : [],
});

describe('App: chat request in flight while the conversation counter changes', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    vi.mocked(getDesigns).mockResolvedValue([
      { id: 'a', name: 'Design a', postcode: '2000' },
      { id: 'b', name: 'Design b', postcode: '2000' },
    ]);
    vi.mocked(getDesign).mockImplementation(async (id: string) => makeDesign(id, `Original ${id}`));
    vi.mocked(getCheckResult).mockResolvedValue(check(false));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('drops a reply (and its new design and warnings) for the same design id when the counter changed meanwhile', async () => {
    let resolve!: (r: ChatResponse) => void;
    vi.mocked(postChat).mockReturnValue(new Promise<ChatResponse>((r) => (resolve = r)));

    render(<App />);
    const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
    await waitFor(() => expect(select.disabled).toBe(false));
    fireEvent.change(select, { target: { value: 'a' } });
    await screen.findByText('Original a');

    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'change it' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await screen.findByTestId('thinking');

    // The counter changes (switch away and back to the same design id) while the request is in flight.
    fireEvent.change(select, { target: { value: 'b' } });
    await screen.findByText('Original b');
    fireEvent.change(select, { target: { value: 'a' } });
    await screen.findByText('Original a');

    // The reply is valid for design "a", but its tag is stale.
    vi.mocked(getCheckResult).mockResolvedValue(check(true));
    resolve({ reply: 'Changed.', toolCalls: [{ name: 'add_bed', arguments: {}, status: 'ok' }], design: makeDesign('a', 'Changed a') });
    await new Promise((r) => setTimeout(r, 0));

    // Observed behaviour of the current guard: the valid reply is discarded, nothing refreshes.
    expect(screen.queryByText('Changed.')).toBeNull();
    expect(screen.queryByText('Changed a')).toBeNull();
    expect(screen.getByText('Original a')).toBeTruthy();
    expect(screen.queryByText('Pet safety unknown.')).toBeNull();
  });

  it('drops a check response that resolves after the counter changed', async () => {
    let resolveFirst!: (r: CheckResult) => void;
    vi.mocked(getCheckResult).mockReturnValueOnce(new Promise<CheckResult>((r) => (resolveFirst = r)));

    render(<App />);
    const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
    await waitFor(() => expect(select.disabled).toBe(false));
    fireEvent.change(select, { target: { value: 'a' } });
    await screen.findByText('Original a');

    // First check for "a" is still pending; the switch changes the counter.
    fireEvent.change(select, { target: { value: 'b' } });
    await screen.findByText('Original b');

    resolveFirst(check(true));
    await new Promise((r) => setTimeout(r, 0));
    expect(screen.queryByText('Pet safety unknown.')).toBeNull();
  });
});
