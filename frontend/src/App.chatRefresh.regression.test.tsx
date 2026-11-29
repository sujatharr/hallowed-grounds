// Regression test for Requirements 14.11, 23.5, 23.9, 23.10.
// A chat reply that carries a changed design must refresh the Warnings_Panel with the new Check_Result.
// Written BEFORE useCheckResult is touched; it must pass against the current hook and after the Requirement 14 fix.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ChatResponse, CheckResult, Design, DesignSummary, Warning } from './api/types';

vi.mock('./api/client', () => ({
  getDesigns: vi.fn(),
  getDesign: vi.fn(),
  createDesign: vi.fn(),
  postChat: vi.fn(),
  setPets: vi.fn(),
  getCheckResult: vi.fn(),
}));

import { getCheckResult, getDesign, getDesigns, postChat } from './api/client';
import { App } from './App';

const getDesignsMock = vi.mocked(getDesigns);
const getDesignMock = vi.mocked(getDesign);
const postChatMock = vi.mocked(postChat);
const getCheckResultMock = vi.mocked(getCheckResult);

const summaries: DesignSummary[] = [{ id: 'd1', name: 'Back Yard', postcode: '2000' }];

const bedPolygon: [number, number][] = [
  [1, 1],
  [6, 1],
  [6, 5],
  [1, 5],
];

function makeDesign(overrides: Partial<Design> = {}): Design {
  return {
    id: 'd1',
    name: 'Back Yard',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ],
    structures: [],
    beds: [{ id: 'b1', name: 'Herb Bed', surface: 'mulch', polygon: bedPolygon }],
    plantPlacements: [{ id: 'p1', plantId: 'basil', bedId: 'b1', position: [2, 2], spread: 0.5 }],
    ...overrides,
  };
}

function warning(placementId: string, message: string, kind: Warning['kind'] = 'scorch'): Warning {
  return { plantId: 'basil', kind, message, placementId, bedId: 'b1' };
}

function makeCheck(warnings: Warning[]): CheckResult {
  return {
    beds: [{ id: 'b1', name: 'Herb Bed', summerHours: 6, winterHours: 3 }],
    warnings,
    unknownPlantIds: [],
    plants: { basil: { commonName: 'Basil', botanicalName: 'Ocimum basilicum' } },
    location: { lat: -33.9, lon: 151.2, fallback: false },
  };
}

const initialCheck = makeCheck([warning('p1', 'Initial scorch warning')]);

// Check_Result returned by the mocked check endpoint. It starts as the initial result and switches to
// `afterReply` at the moment the chat reply resolves, as the real backend would after the design changed.
let currentCheck: CheckResult = initialCheck;

function replyWith(design: Design, afterReply: CheckResult) {
  postChatMock.mockImplementation(async () => {
    currentCheck = afterReply;
    const response: ChatResponse = { reply: 'Done.', toolCalls: [], design };
    return response;
  });
}

async function loadDesignAndSend() {
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: 'd1' } });
  await screen.findByText('Initial scorch warning');

  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'change the yard' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await screen.findByTestId('message-assistant');
}

describe('chat refresh regression: reply with a changed design refreshes the Warnings_Panel', () => {
  beforeEach(() => {
    // jsdom reports a 0x0 box; give the panel a real size so the plan transform succeeds.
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
    currentCheck = initialCheck;
    getDesignsMock.mockResolvedValue(summaries);
    getDesignMock.mockResolvedValue(makeDesign());
    getCheckResultMock.mockImplementation(async () => currentCheck);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('removal reply: removed plant warning disappears', async () => {
    replyWith(makeDesign({ plantPlacements: [] }), makeCheck([]));

    await loadDesignAndSend();

    expect(await screen.findByText('No warnings found.')).toBeTruthy();
    expect(screen.queryByText('Initial scorch warning')).toBeNull();
  });

  it('pets-change reply: new pet warning appears', async () => {
    replyWith(makeDesign({ hasPets: true }), makeCheck([warning('p1', 'Toxic to pets warning', 'pet_toxic')]));

    await loadDesignAndSend();

    expect(await screen.findByText('Toxic to pets warning')).toBeTruthy();
    expect(screen.queryByText('Initial scorch warning')).toBeNull();
  });

  it('placement reply: warning for the new placement appears', async () => {
    replyWith(
      makeDesign({
        plantPlacements: [
          { id: 'p1', plantId: 'basil', bedId: 'b1', position: [2, 2], spread: 0.5 },
          { id: 'p2', plantId: 'basil', bedId: 'b1', position: [2.2, 2.2], spread: 0.5 },
        ],
      }),
      makeCheck([warning('p1', 'Initial scorch warning'), warning('p2', 'Crowded new placement warning', 'crowding')]),
    );

    await loadDesignAndSend();

    expect(await screen.findByText('Crowded new placement warning')).toBeTruthy();
  });

  it('generic reply with a different design: new warnings replace the old ones', async () => {
    replyWith(
      makeDesign({ beds: [{ id: 'b1', name: 'Herb Bed', surface: 'gravel', polygon: bedPolygon }] }),
      makeCheck([warning('p1', 'Possum visit warning', 'possum')]),
    );

    await loadDesignAndSend();

    expect(await screen.findByText('Possum visit warning')).toBeTruthy();
    expect(screen.queryByText('Initial scorch warning')).toBeNull();
  });
});
