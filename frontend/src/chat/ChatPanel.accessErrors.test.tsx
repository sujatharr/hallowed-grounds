import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import type { ChatResponse } from '../api/types';

// Validates: Requirements 1.15, 2.13, 3.16, 5.13
// Chat errors for 401 (access prompt), 429 (rate limit) and 400 (length), through the real ChatPanel and useChat.

vi.mock('../api/client', () => ({ postChat: vi.fn(), getDesign: vi.fn(() => new Promise(() => {})) }));

import { postChat } from '../api/client';
import { ChatPanel } from './ChatPanel';

const postChatMock = vi.mocked(postChat);
const ACCESS_PROMPT = 'Enter the access code to chat or edit';

/** Renders the panel, types `text`, presses Send, then fails the postChat call with `error`. */
async function sendAndFail(text: string, error: ApiError) {
  let reject!: (e: unknown) => void;
  postChatMock.mockReturnValueOnce(new Promise<ChatResponse>((_, rej) => (reject = rej)));
  render(<ChatPanel designId="d1" onDesignUpdated={() => {}} />);
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: 'Send' }));
  await act(async () => reject(error));
}

const input = () => screen.getByLabelText('Message') as HTMLInputElement;

describe('ChatPanel access, rate limit and length errors', () => {
  beforeEach(() => postChatMock.mockReset());

  it('401 adds an assistant-side access prompt message and keeps the typed text', async () => {
    await sendAndFail('add a bed', new ApiError({ kind: 'unauthorized', message: ACCESS_PROMPT }));

    const assistant = screen.getAllByTestId('message-assistant');
    expect(assistant).toHaveLength(1);
    expect(assistant[0].textContent).toContain(ACCESS_PROMPT);
    expect(input().value).toBe('add a bed');
  });

  it('429 shows the backend message', async () => {
    const message = 'Chat limit reached. Try again in 60 seconds.';
    await sendAndFail('hello', new ApiError({ kind: 'rate_limited', message, retryAfterSeconds: 60 }));

    expect(screen.getAllByText(message).length).toBeGreaterThan(0);
    expect(screen.queryByTestId('thinking')).toBeNull();
  });

  it('400 for length shows the backend message', async () => {
    const message = 'The request was not accepted: message is longer than 500 characters';
    await sendAndFail('x'.repeat(600), new ApiError({ kind: 'bad_request', message }));

    expect(screen.getAllByText(message).length).toBeGreaterThan(0);
  });
});
