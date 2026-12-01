import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ChatResponse, Design, DesignSummary } from './api/types';

vi.mock('./api/client', () => ({
  getDesigns: vi.fn(),
  getDesign: vi.fn(),
  createDesign: vi.fn(),
  postChat: vi.fn(),
  setPets: vi.fn(),
  getCheckResult: vi.fn(() => new Promise(() => {})),
}));

import { getDesign, getDesigns, postChat } from './api/client';
import { App } from './App';

const getDesignsMock = vi.mocked(getDesigns);
const getDesignMock = vi.mocked(getDesign);
const postChatMock = vi.mocked(postChat);

const summaries: DesignSummary[] = [
  { id: 'd1', name: 'Back Yard', postcode: '2000' },
  { id: 'd2', name: 'Front Yard', postcode: '2000' },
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
    beds: [
      {
        id: 'b1',
        name: 'Original Bed',
        surface: 'mulch',
        polygon: [
          [1, 1],
          [4, 1],
          [4, 4],
        ],
      },
    ],
    plantPlacements: [],
    ...overrides,
  };
}

const updatedDesign = makeDesign({
  beds: [
    {
      id: 'b2',
      name: 'Herb Bed',
      surface: 'gravel',
      polygon: [
        [5, 5],
        [8, 5],
        [8, 8],
      ],
    },
  ],
});

function reply(overrides: Partial<ChatResponse> = {}): ChatResponse {
  return { reply: 'Done.', toolCalls: [], design: null, ...overrides };
}

async function loadDesignAndSend(text = 'add a bed') {
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: 'd1' } });
  await screen.findByText('Original Bed');

  fireEvent.change(screen.getByLabelText('Message'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await screen.findByTestId('message-assistant');
  return select;
}

describe('App chat-driven redraw', () => {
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
    getDesignsMock.mockResolvedValue(summaries);
    getDesignMock.mockResolvedValue(makeDesign());
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('redraws the plan for a non-null design and keeps the selector selection', async () => {
    postChatMock.mockResolvedValue(reply({ design: updatedDesign }));

    const select = await loadDesignAndSend();

    expect(await screen.findByText('Herb Bed')).toBeTruthy();
    expect(screen.queryByText('Original Bed')).toBeNull();
    expect(select.value).toBe('d1');
    expect(getDesignMock).toHaveBeenCalledTimes(1);
  });

  it('keeps the current drawing when the design is null', async () => {
    postChatMock.mockResolvedValue(reply({ design: null }));

    const select = await loadDesignAndSend();

    expect(screen.getByText('Done.')).toBeTruthy();
    expect(screen.getByText('Original Bed')).toBeTruthy();
    expect(screen.getAllByTestId('bed')).toHaveLength(1);
    expect(select.value).toBe('d1');
  });

  it('shows "Saved" when a reply with design null ran create_draft and apply_layout', async () => {
    postChatMock.mockResolvedValue(
      reply({
        design: null,
        toolCalls: [
          { name: 'create_draft', arguments: {}, status: 'ok' },
          { name: 'apply_layout', arguments: {}, status: 'ok' },
        ],
      }),
    );

    await loadDesignAndSend();

    expect(await screen.findByText('Saved')).toBeTruthy();
  });

  it('shows ok and error markers for tool steps', async () => {
    postChatMock.mockResolvedValue(
      reply({
        toolCalls: [
          { name: 'add_bed', arguments: {}, status: 'ok' },
          { name: 'remove_item', arguments: {}, status: 'error' },
        ],
      }),
    );

    await loadDesignAndSend();

    fireEvent.click(await screen.findByRole('button', { name: /2 steps/ }));
    const steps = await screen.findAllByRole('listitem');
    expect(steps).toHaveLength(2);
    expect(steps[0].className).toContain('chat-steps__step--ok');
    expect(steps[0].textContent).toContain('Added a bed');
    expect(steps[1].className).toContain('chat-steps__step--error');
    expect(steps[1].textContent).toContain('Removed an item');
  });
});
