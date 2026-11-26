import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChatResponse } from '../api/types';

vi.mock('../api/client', () => ({ postChat: vi.fn() }));

import { postChat } from '../api/client';
import { ChatPanel } from './ChatPanel';

const postChatMock = vi.mocked(postChat);

function deferNextCall() {
  let resolve!: (r: ChatResponse) => void;
  const promise = new Promise<ChatResponse>((res) => {
    resolve = res;
  });
  postChatMock.mockReturnValueOnce(promise);
  return resolve;
}

beforeEach(() => {
  postChatMock.mockReset();
});

describe('ChatPanel', () => {
  it('renders messages in order and shows the thinking indicator while pending', async () => {
    const resolve = deferNextCall();
    render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);

    expect(screen.queryByTestId('thinking')).toBeNull();
    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'hello' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(screen.getByTestId('thinking')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Send' })).toHaveProperty('disabled', true);

    await act(async () => resolve({ reply: 'hi there', toolCalls: [], design: null }));

    expect(screen.queryByTestId('thinking')).toBeNull();
    const ids = screen
      .getAllByTestId(/^message-/)
      .map((el) => [el.getAttribute('data-testid'), el.textContent]);
    expect(ids).toHaveLength(2);
    expect(ids[0][0]).toBe('message-user');
    expect(ids[0][1]).toContain('hello');
    expect(ids[1][0]).toBe('message-assistant');
    expect(ids[1][1]).toContain('hi there');
  });

  it('renders tool steps with distinct ok and error markers', async () => {
    const resolve = deferNextCall();
    render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'go' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await act(async () =>
      resolve({
        reply: 'done',
        toolCalls: [
          { name: 'add_bed', arguments: {}, status: 'ok' },
          { name: 'remove_item', arguments: {}, status: 'error' },
        ],
        design: null,
      }),
    );

    const items = within(screen.getByRole('list', { name: 'Tool steps' })).getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0].textContent).toContain('Added a bed');
    expect(items[0].textContent).toContain('✓');
    expect(items[0].textContent).toContain('(ok)');
    expect(items[1].textContent).toContain('Removed an item');
    expect(items[1].textContent).toContain('✗');
    expect(items[1].textContent).toContain('(error)');
    expect(items[0].className).not.toBe(items[1].className);
  });

  it('shows no tool list when there are no tool calls', async () => {
    const resolve = deferNextCall();
    render(<ChatPanel designId="a" onDesignUpdated={vi.fn()} />);

    fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'hi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await act(async () => resolve({ reply: 'just text', toolCalls: [], design: null }));

    expect(screen.getByTestId('message-assistant')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Tool steps' })).toBeNull();
  });

  it('disables the input and button when there is no Design', () => {
    render(<ChatPanel designId={null} onDesignUpdated={vi.fn()} />);
    expect(screen.getByLabelText('Message')).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Send' })).toHaveProperty('disabled', true);
  });
});

