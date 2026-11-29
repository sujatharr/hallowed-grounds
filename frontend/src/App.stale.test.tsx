import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { App } from './App';
import { ApiError } from './api/errors';
import type { ChatResponse, Design } from './api/types';

vi.mock('./api/client', () => ({
  getDesigns: vi.fn(),
  getDesign: vi.fn(),
  createDesign: vi.fn(),
  postChat: vi.fn(),
  setPets: vi.fn(),
  getCheckResult: vi.fn(() => new Promise(() => {})),
}));

import { getDesign, getDesigns, postChat } from './api/client';

function makeDesign(id: string, name: string, bedName: string): Design {
  return {
    id,
    name,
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

const designA = makeDesign('a', 'Design A', 'Original A Bed');
const designB = makeDesign('b', 'Design B', 'B Bed');
const updatedA = makeDesign('a', 'Design A', 'Changed By Chat Bed');

async function setupAndSend() {
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));

  fireEvent.change(select, { target: { value: 'a' } });
  await screen.findByText('Original A Bed');

  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'add a bed' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await screen.findByTestId('thinking');

  fireEvent.change(select, { target: { value: 'b' } });
  await screen.findByText('B Bed');
  fireEvent.change(select, { target: { value: 'a' } });
  await screen.findByText('Original A Bed');
}

function expectNothingFromStaleReply() {
  expect(screen.queryByTestId('message-assistant')).toBeNull();
  expect(screen.queryByRole('button', { name: /steps?$/ })).toBeNull();
  expect(screen.queryByText('Added a bed')).toBeNull();
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('Original A Bed')).toBeTruthy();
  expect(screen.queryByText('Changed By Chat Bed')).toBeNull();
}

describe('App: stale chat response after switching away and back', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 800,
      bottom: 600,
      toJSON: () => ({}),
    });
    vi.mocked(getDesigns).mockResolvedValue([
      { id: 'a', name: 'Design A', postcode: '2000' },
      { id: 'b', name: 'Design B', postcode: '2000' },
    ]);
    vi.mocked(getDesign).mockImplementation(async (id: string) => (id === 'a' ? designA : designB));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('discards a resolved response from before the switch', async () => {
    let resolve!: (r: ChatResponse) => void;
    vi.mocked(postChat).mockReturnValue(new Promise<ChatResponse>((r) => (resolve = r)));

    await setupAndSend();
    resolve({
      reply: 'Done, bed added.',
      toolCalls: [{ name: 'add_bed', arguments: {}, status: 'ok' }],
      design: updatedA,
    });
    // Let the settled promise's handlers run.
    await new Promise((r) => setTimeout(r, 0));

    expectNothingFromStaleReply();
    expect(screen.queryByText('Done, bed added.')).toBeNull();
  });

  it('shows no error when a request from before the switch is rejected', async () => {
    let reject!: (e: unknown) => void;
    vi.mocked(postChat).mockReturnValue(new Promise<ChatResponse>((_, rej) => (reject = rej)));

    await setupAndSend();
    reject(new ApiError({ kind: 'bad_gateway', message: 'Stale failure message.' }));
    await new Promise((r) => setTimeout(r, 0));

    expectNothingFromStaleReply();
    expect(screen.queryByText('Stale failure message.')).toBeNull();
  });
});
