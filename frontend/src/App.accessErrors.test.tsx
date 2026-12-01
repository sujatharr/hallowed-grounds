import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { App } from './App';
import { ApiError } from './api/errors';
import type { CheckResult, Design } from './api/types';

// Validates: Requirements 1.15, 2.13, 2.14, 2.20, 3.16, 5.13
// Each of the six edit calls shows a 401 access prompt, a 403 backend message and a 429 backend message.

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
  setKeep: vi.fn(),
  getSunMap: vi.fn(),
}));

import * as client from './api/client';

const mocks = client as unknown as Record<string, ReturnType<typeof vi.fn>>;

const ACCESS_PROMPT = 'Enter the access code to chat or edit';
const FORBIDDEN = 'That access code is not right for this demo.';
const RATE_LIMITED = 'Too many edits. Try again in 30 seconds.';

const design = {
  id: 'a',
  name: 'Design a',
  postcode: '2000',
  northAngle: 0,
  lotBoundary: [[0, 0], [20, 0], [20, 10], [0, 10]],
  structures: [
    { id: 'h1', type: 'house', name: 'House', polygon: [[12, 1], [18, 1], [18, 4], [12, 4]] },
    { id: 'r1', type: 'louvred_roof', name: 'Pergola', polygon: [[1, 6], [4, 6], [4, 9], [1, 9]], louvreState: 'closed' },
  ],
  beds: [{ id: 'b1', name: 'Herb Bed', surface: 'mulch', polygon: [[1, 1], [8, 1], [8, 5], [1, 5]] }],
  plantPlacements: [
    { id: 'p1', plantId: 'lav', bedId: 'b1', position: [2, 3], spread: 1 },
    { id: 'p2', plantId: 'lav', bedId: 'b1', position: [5, 3], spread: 1, keep: true },
  ],
  hasPets: false,
} as unknown as Design;

const CHECK = {
  beds: [],
  unknownPlantIds: [],
  plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
  location: { lat: 0, lon: 0, fallback: false },
  warnings: [],
} as unknown as CheckResult;

async function load() {
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: 'a' } });
  await waitFor(() => expect(screen.getAllByTestId('plant').length).toBe(2));
  await screen.findByTestId('louvre-pill');
}

const panel = () => screen.getByTestId('selection-panel');

interface Control {
  name: string;
  call: string;
  /** Performs the user action that triggers the call. */
  act: () => void;
}

const controls: Control[] = [
  {
    name: 'pets toggle',
    call: 'setPets',
    act: () => fireEvent.click(screen.getByRole('checkbox', { name: 'Pets' })),
  },
  {
    name: 'remove item',
    call: 'removeItem',
    act: () => {
      fireEvent.keyDown(screen.getAllByTestId('plant')[0], { key: 'Enter' });
      fireEvent.click(within(panel()).getByRole('button', { name: 'Remove' }));
    },
  },
  {
    name: 'clear plants',
    call: 'clearPlants',
    act: () => {
      fireEvent.click(screen.getByRole('button', { name: 'Clear plants' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear plants' }));
    },
  },
  {
    name: 'tidy bed',
    call: 'arrangeBed',
    act: () => {
      fireEvent.keyDown(screen.getByRole('button', { name: /Herb Bed/ }), { key: 'Enter' });
      fireEvent.click(within(panel()).getByRole('button', { name: 'Tidy bed' }));
    },
  },
  {
    name: 'louvre pill',
    call: 'setLouvres',
    act: () => fireEvent.click(screen.getByTestId('louvre-pill')),
  },
  {
    name: 'stop keeping',
    call: 'setKeep',
    act: () => {
      fireEvent.keyDown(screen.getAllByTestId('plant')[1], { key: 'Enter' });
      fireEvent.click(within(panel()).getByRole('button', { name: 'Stop keeping' }));
    },
  },
];

const errors = [
  { label: '401 shows the access prompt', error: new ApiError({ kind: 'unauthorized', message: ACCESS_PROMPT }), text: ACCESS_PROMPT },
  { label: '403 shows the backend message', error: new ApiError({ kind: 'forbidden', message: FORBIDDEN }), text: FORBIDDEN },
  {
    label: '429 shows the backend message',
    error: new ApiError({ kind: 'rate_limited', message: RATE_LIMITED, retryAfterSeconds: 30 }),
    text: RATE_LIMITED,
  },
];

describe('App: edit controls show access and rate-limit errors', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    mocks.getDesigns.mockResolvedValue([{ id: 'a', name: 'Design a', postcode: '2000' }]);
    mocks.getDesign.mockResolvedValue(design);
    mocks.getCheckResult.mockResolvedValue(CHECK);
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  for (const control of controls) {
    for (const { label, error, text } of errors) {
      it(`${control.name}: ${label}`, async () => {
        mocks[control.call].mockRejectedValue(error);
        await load();
        control.act();

        await waitFor(() => expect(mocks[control.call]).toHaveBeenCalled());
        expect((await screen.findAllByText(text)).length).toBeGreaterThan(0);
      });
    }
  }
});
