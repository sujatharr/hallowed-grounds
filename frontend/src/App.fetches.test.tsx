// Requirements 14.1, 14.2, 14.3, 23.4, 23.6, 23.8.
// One check request per design switch and per new design; the design: null chat path; a failed post-chat check.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from './api/errors';
import type { ChatResponse, CheckResult, Design, DesignSummary } from './api/types';

vi.mock('./api/client', () => ({
  getDesigns: vi.fn(),
  getDesign: vi.fn(),
  createDesign: vi.fn(),
  postChat: vi.fn(),
  setPets: vi.fn(),
  getCheckResult: vi.fn(),
}));

import { createDesign, getCheckResult, getDesign, getDesigns, postChat } from './api/client';
import { App } from './App';

const summaries: DesignSummary[] = [
  { id: 'd1', name: 'Back Yard', postcode: '2000' },
  { id: 'd2', name: 'Front Yard', postcode: '2000' },
];

function makeDesign(id: string, bedName = `Bed ${id}`): Design {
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

function makeCheck(message: string | null): CheckResult {
  return {
    beds: [],
    unknownPlantIds: [],
    plants: { fern: { commonName: 'Fern', botanicalName: 'Fernus' } },
    location: { lat: 0, lon: 0, fallback: false },
    warnings:
      message === null
        ? []
        : [{ plantId: 'fern', kind: 'pet_unlisted', message, placementId: 'p', bedId: 'b' }],
  };
}

const settle = () => act(async () => void (await new Promise((r) => setTimeout(r, 20))));

async function selectDesign(id: string, bedName: string) {
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: id } });
  await screen.findByText(bedName);
}

async function send(text: string) {
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await screen.findByTestId('message-assistant');
}

describe('App fetch counts and chat refresh paths', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    vi.mocked(getDesigns).mockResolvedValue(summaries);
    vi.mocked(getDesign).mockImplementation(async (id: string) => makeDesign(id));
    vi.mocked(getCheckResult).mockResolvedValue(makeCheck(null));
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('sends exactly one check request per design switch', async () => {
    render(<App />);
    await selectDesign('d1', 'Bed d1');
    await settle();
    expect(getCheckResult).toHaveBeenCalledTimes(1);
    expect(getCheckResult).toHaveBeenLastCalledWith('d1');

    await selectDesign('d2', 'Bed d2');
    await settle();
    expect(getCheckResult).toHaveBeenCalledTimes(2);
    expect(getCheckResult).toHaveBeenLastCalledWith('d2');
  });

  it('sends exactly one check request for a new design', async () => {
    vi.mocked(createDesign).mockResolvedValue(makeDesign('d3'));
    render(<App />);
    await screen.findByLabelText('Design');

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Side Yard' } });
    fireEvent.change(screen.getByLabelText('Postcode'), { target: { value: '2000' } });
    fireEvent.change(screen.getByLabelText('Lot width (m)'), { target: { value: '20' } });
    fireEvent.change(screen.getByLabelText('Lot depth (m)'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create design' }));
    await screen.findByText('Bed d3');
    await settle();

    expect(createDesign).toHaveBeenCalledTimes(1);
    expect(getCheckResult).toHaveBeenCalledTimes(1);
    expect(getCheckResult).toHaveBeenCalledWith('d3');
  });

  it('design: null after a design-changing tool: GET design once, then one check', async () => {
    render(<App />);
    await selectDesign('d1', 'Bed d1');
    await settle();
    expect(getDesign).toHaveBeenCalledTimes(1);
    expect(getCheckResult).toHaveBeenCalledTimes(1);

    vi.mocked(getDesign).mockResolvedValue(makeDesign('d1', 'Fetched Bed'));
    vi.mocked(getCheckResult).mockResolvedValue(makeCheck('Fresh warning'));
    const response: ChatResponse = {
      reply: 'Done.',
      toolCalls: [{ name: 'add_bed', arguments: {}, status: 'ok' }],
      design: null,
    };
    vi.mocked(postChat).mockResolvedValue(response);
    await send('add a bed');

    expect(await screen.findByText('Fetched Bed')).toBeTruthy();
    expect(await screen.findByText('Fresh warning')).toBeTruthy();
    await settle();
    expect(getDesign).toHaveBeenCalledTimes(2);
    expect(getDesign).toHaveBeenLastCalledWith('d1');
    expect(getCheckResult).toHaveBeenCalledTimes(2);
  });

  it('design: null after a read-only tool: no design fetch and no new check', async () => {
    render(<App />);
    await selectDesign('d1', 'Bed d1');
    await settle();

    vi.mocked(postChat).mockResolvedValue({
      reply: 'Here.',
      toolCalls: [{ name: 'get_design', arguments: {}, status: 'ok' }],
      design: null,
    });
    await send('show me');
    await settle();

    expect(getDesign).toHaveBeenCalledTimes(1);
    expect(getCheckResult).toHaveBeenCalledTimes(1);
  });

  it('a failed post-chat check shows the error with Retry and not the old warnings; Retry sends one request', async () => {
    vi.mocked(getCheckResult).mockResolvedValueOnce(makeCheck('Old warning'));
    render(<App />);
    await selectDesign('d1', 'Bed d1');
    expect(await screen.findByText('Old warning')).toBeTruthy();

    vi.mocked(getCheckResult).mockRejectedValueOnce(new ApiError({ kind: 'bad_gateway', message: 'Check failed.' }));
    vi.mocked(postChat).mockResolvedValue({
      reply: 'Done.',
      toolCalls: [],
      design: makeDesign('d1', 'Changed Bed'),
    });
    await send('change it');

    expect(await screen.findByText('Check failed.')).toBeTruthy();
    expect(screen.queryByText('Old warning')).toBeNull();
    const callsBeforeRetry = vi.mocked(getCheckResult).mock.calls.length;

    vi.mocked(getCheckResult).mockResolvedValueOnce(makeCheck('New warning'));
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('New warning')).toBeTruthy();
    await settle();
    expect(getCheckResult).toHaveBeenCalledTimes(callsBeforeRetry + 1);
  });

  it('discards a design fetch response when the design was switched meanwhile', async () => {
    render(<App />);
    await selectDesign('d1', 'Bed d1');
    await settle();

    let resolveFetch!: (d: Design) => void;
    vi.mocked(getDesign).mockReturnValueOnce(new Promise<Design>((r) => (resolveFetch = r)));
    vi.mocked(postChat).mockResolvedValue({
      reply: 'Done.',
      toolCalls: [{ name: 'add_bed', arguments: {}, status: 'ok' }],
      design: null,
    });
    await send('add a bed');

    await selectDesign('d2', 'Bed d2');
    await settle();
    const checks = vi.mocked(getCheckResult).mock.calls.length;

    await act(async () => resolveFetch(makeDesign('d1', 'Late Bed')));
    await settle();

    expect(screen.queryByText('Late Bed')).toBeNull();
    expect(screen.getByText('Bed d2')).toBeTruthy();
    expect(getCheckResult).toHaveBeenCalledTimes(checks);
  });
});
