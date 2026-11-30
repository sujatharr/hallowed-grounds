import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ChatResponse, Design, DesignSummary } from './api/types';

// Validates: Requirements 7.28, 7.29, 9.11
// Contract for task 18.4: the chat response carries `createdDraftId`; the frontend loads that design by id,
// reloads the design list and switches to it. Tool-call records and draft names play no part.

vi.mock('./api/client', () => ({
  getDesigns: vi.fn(),
  getDesign: vi.fn(),
  createDesign: vi.fn(),
  postChat: vi.fn(),
  setPets: vi.fn(),
  getSunMap: vi.fn(() => new Promise(() => {})),
  getCheckResult: vi.fn(() => new Promise(() => {})),
}));

import { getDesign, getDesigns, postChat } from './api/client';
import { App } from './App';

const getDesignsMock = vi.mocked(getDesigns);
const getDesignMock = vi.mocked(getDesign);
const postChatMock = vi.mocked(postChat);

const original: DesignSummary = { id: 'd1', name: 'Back Yard', postcode: '2000' };
const draftSummary: DesignSummary = { id: 'draft1', name: 'Concept A', postcode: '2000', draftOf: 'd1' };

function makeDesign(overrides: Partial<Design> = {}): Design {
  return {
    id: 'd1',
    name: 'Back Yard',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [20, 0], [20, 10], [0, 10]],
    structures: [],
    beds: [{ id: 'b1', name: 'Original Bed', surface: 'mulch', polygon: [[1, 1], [4, 1], [4, 4]] }],
    plantPlacements: [],
    ...overrides,
  };
}

const draftDesign = makeDesign({
  id: 'draft1',
  name: 'Concept A',
  draftOf: 'd1',
  beds: [{ id: 'b9', name: 'Draft Bed', surface: 'gravel', polygon: [[5, 5], [8, 5], [8, 8]] }],
} as Partial<Design>);

function reply(overrides: Partial<ChatResponse> = {}): ChatResponse {
  return { reply: 'Done.', toolCalls: [], design: null, ...overrides };
}

const createDraftCall = (status: 'ok' | 'error') => ({
  name: 'create_draft',
  arguments: { design_id: 'd1', name: 'Concept A' },
  status,
});

async function sendMessage(text: string) {
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
}

async function loadOriginal() {
  render(<App />);
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: 'd1' } });
  await screen.findByText('Original Bed');
  return select;
}

describe('App create_draft switch', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    getDesignsMock.mockResolvedValueOnce([original]).mockResolvedValue([original, draftSummary]);
    getDesignMock.mockImplementation(async (id: string) => (id === 'draft1' ? draftDesign : makeDesign()));
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('switches the plan and selector to the Draft and keeps the conversation history', async () => {
    postChatMock.mockResolvedValue(reply({ toolCalls: [createDraftCall('ok')], createdDraftId: 'draft1' }));
    const select = await loadOriginal();

    await sendMessage('make me a concept');
    await screen.findByText('Draft Bed');

    expect(screen.queryByText('Original Bed')).toBeNull();
    expect(select.value).toBe('draft1');
    expect(screen.getByRole('option', { name: 'Concept A (draft of Back Yard)' })).toBeTruthy();
    // History is kept: the user message and the reply are still on screen.
    expect(screen.getByText('make me a concept')).toBeTruthy();
    expect(screen.getByText('Done.')).toBeTruthy();
    expect(screen.getAllByTestId('message-user')).toHaveLength(1);
    expect(screen.getAllByTestId('message-assistant')).toHaveLength(1);
  });

  it('sends the Draft id, with the earlier history, in the next chat request', async () => {
    postChatMock.mockResolvedValue(reply({ toolCalls: [createDraftCall('ok')], createdDraftId: 'draft1' }));
    await loadOriginal();

    await sendMessage('make me a concept');
    await screen.findByText('Draft Bed');
    expect(postChatMock.mock.calls[0][0].designId).toBe('d1');

    postChatMock.mockResolvedValue(reply({ reply: 'Second.' }));
    await sendMessage('now add herbs');
    await screen.findByText('Second.');

    const second = postChatMock.mock.calls[1][0];
    expect(second.designId).toBe('draft1');
    expect(second.messages).toEqual([
      { role: 'user', content: 'make me a concept' },
      { role: 'assistant', content: 'Done.' },
      { role: 'user', content: 'now add herbs' },
    ]);
    expect(screen.getAllByTestId('message-user')).toHaveLength(2);
  });

  it('does not switch when the create_draft call failed', async () => {
    postChatMock.mockResolvedValue(reply({ toolCalls: [createDraftCall('error')] }));
    const select = await loadOriginal();

    await sendMessage('make me a concept');
    await screen.findByText('Done.');

    expect(select.value).toBe('d1');
    expect(screen.getByText('Original Bed')).toBeTruthy();
    expect(screen.queryByText('Draft Bed')).toBeNull();
  });

  it('does not switch when the response has no createdDraftId, even if the tool-call record shows create_draft', async () => {
    postChatMock.mockResolvedValue(reply({ toolCalls: [createDraftCall('ok')] }));
    const select = await loadOriginal();

    await sendMessage('make me a concept');
    await screen.findByText('Done.');

    expect(select.value).toBe('d1');
    expect(screen.getByText('Original Bed')).toBeTruthy();
    expect(screen.queryByText('Draft Bed')).toBeNull();
    expect(getDesignMock).not.toHaveBeenCalledWith('draft1');
  });

  it('switches to the createdDraftId when two drafts share the same name', async () => {
    const twin: DesignSummary = { id: 'draft0', name: 'Concept A', postcode: '2000', draftOf: 'd1' };
    getDesignsMock.mockReset();
    getDesignsMock.mockResolvedValueOnce([original]).mockResolvedValue([original, twin, draftSummary]);
    postChatMock.mockResolvedValue(reply({ toolCalls: [createDraftCall('ok')], createdDraftId: 'draft1' }));
    const select = await loadOriginal();

    await sendMessage('make me a concept');
    await screen.findByText('Draft Bed');

    expect(select.value).toBe('draft1');
    expect(getDesignMock).not.toHaveBeenCalledWith('draft0');
  });
  it('still resets the conversation when the user picks another design in the selector', async () => {
    postChatMock.mockResolvedValue(reply({ toolCalls: [createDraftCall('ok')], createdDraftId: 'draft1' }));
    const select = await loadOriginal();
    await sendMessage('make me a concept');
    await screen.findByText('Draft Bed');

    fireEvent.change(select, { target: { value: 'd1' } });
    await screen.findByText('Original Bed');
    await waitFor(() => expect(screen.queryAllByTestId('message-user')).toHaveLength(0));
  });
});
