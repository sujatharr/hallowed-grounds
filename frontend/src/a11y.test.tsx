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

const summaries: DesignSummary[] = [{ id: 'd1', name: 'Back Yard', postcode: '2000' }];

const design: Design = {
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
  beds: [],
  plantPlacements: [],
};

const okReply: ChatResponse = { reply: 'Done.', toolCalls: [], design: null };

async function loadDesign() {
  const select = (await screen.findByLabelText('Design')) as HTMLSelectElement;
  await waitFor(() => expect(select.disabled).toBe(false));
  fireEvent.change(select, { target: { value: 'd1' } });
  await screen.findByRole('img', { name: /Back Yard/ });
}

describe('accessibility', () => {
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
    getDesignsMock.mockResolvedValue(summaries);
    getDesignMock.mockResolvedValue(design);
    postChatMock.mockResolvedValue(okReply);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('sends the message when Enter is pressed in the chat input', async () => {
    render(<App />);
    await loadDesign();

    const input = screen.getByLabelText('Message');
    fireEvent.change(input, { target: { value: 'add a bed' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    await screen.findByText('Done.');
    expect(postChatMock).toHaveBeenCalledTimes(1);
    expect(postChatMock.mock.calls[0][0]).toEqual({
      designId: 'd1',
      messages: [{ role: 'user', content: 'add a bed' }],
    });
  });

  it('sends nothing when Enter is pressed on a blank input', async () => {
    render(<App />);
    await loadDesign();

    const input = screen.getByLabelText('Message');
    fireEvent.keyDown(input, { key: 'Enter' });
    fireEvent.change(input, { target: { value: '   ' } });
    fireEvent.keyDown(input, { key: 'Enter' });

    expect(postChatMock).not.toHaveBeenCalled();
    expect(screen.queryByTestId('message-user')).toBeNull();
  });

  it('gives every header and chat input an accessible name', async () => {
    render(<App />);
    await loadDesign();

    expect(screen.getByLabelText('Design')).toBeTruthy();
    for (const name of ['Name', 'Postcode', 'Lot width (m)', 'Lot depth (m)', 'North angle (°)']) {
      expect(screen.getByLabelText(name)).toBeTruthy();
    }
    expect(screen.getByLabelText('Message')).toBeTruthy();

    // No form control is left without a label.
    const controls = document.querySelectorAll('input, select, textarea');
    expect(controls.length).toBeGreaterThanOrEqual(7);
    controls.forEach((el) => {
      const labelled = (el as HTMLInputElement).labels?.length || el.getAttribute('aria-label');
      expect(labelled).toBeTruthy();
    });
  });

  it('names the SVG after the design when loaded and uses a default name when not', async () => {
    render(<App />);
    const img = await screen.findByRole('img', { name: 'Plan view: no design loaded' });
    expect(img.tagName.toLowerCase()).toBe('svg');

    await loadDesign();
    const loaded = screen.getByRole('img', { name: /Back Yard/ });
    expect(loaded.tagName.toLowerCase()).toBe('svg');
    expect(screen.queryByRole('img', { name: 'Plan view: no design loaded' })).toBeNull();
  });
});
