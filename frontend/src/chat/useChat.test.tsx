import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import type { ChatResponse, Design } from '../api/types';

vi.mock('../api/client', () => ({ postChat: vi.fn(), getDesign: vi.fn(() => new Promise(() => {})) }));

import { postChat } from '../api/client';
import { useChat } from './useChat';

const postChatMock = vi.mocked(postChat);

interface Deferred {
  resolve: (r: ChatResponse) => void;
  reject: (e: unknown) => void;
}

/** Make postChat return a promise the test settles by hand. */
function deferNextCall(): Deferred {
  let resolve!: Deferred['resolve'];
  let reject!: Deferred['reject'];
  const promise = new Promise<ChatResponse>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  postChatMock.mockReturnValueOnce(promise);
  return { resolve, reject };
}

function reply(text: string, design: Design | null = null): ChatResponse {
  return {
    reply: text,
    toolCalls: [{ name: 'add_bed', arguments: {}, status: 'ok' }],
    design,
  };
}

function setup(initialId: string | null = 'a') {
  const onDesignUpdated = vi.fn();
  const hook = renderHook(({ id }) => useChat(id, onDesignUpdated), {
    initialProps: { id: initialId },
  });
  return { ...hook, onDesignUpdated };
}

beforeEach(() => {
  postChatMock.mockReset();
});

describe('useChat', () => {
  it('sends the whole Conversation and the designId', async () => {
    const { result } = setup('a');

    const first = deferNextCall();
    act(() => result.current.send('hello'));
    expect(postChatMock).toHaveBeenLastCalledWith({
      designId: 'a',
      messages: [{ role: 'user', content: 'hello' }],
    });
    await act(async () => first.resolve(reply('hi')));

    const second = deferNextCall();
    act(() => result.current.send('add a bed'));
    expect(postChatMock).toHaveBeenLastCalledWith({
      designId: 'a',
      messages: [
        { role: 'user', content: 'hello' },
        { role: 'assistant', content: 'hi' },
        { role: 'user', content: 'add a bed' },
      ],
    });
    await act(async () => second.resolve(reply('done')));
  });

  it('clears the Conversation, tool steps and error on design switch', async () => {
    const { result, rerender } = setup('a');
    const call = deferNextCall();
    act(() => result.current.send('hello'));
    await act(async () => call.resolve(reply('hi')));
    expect(result.current.state.messages).toHaveLength(2);
    expect(result.current.state.messages[1].toolCalls).toEqual([
      { name: 'add_bed', arguments: {}, status: 'ok' },
    ]);

    rerender({ id: 'b' });
    expect(result.current.state.messages).toEqual([]);
    expect(result.current.error).toBeNull();
    expect(result.current.pending).toBe(false);
  });

  it('ignores submissions while a request is pending', async () => {
    const { result } = setup('a');
    const call = deferNextCall();
    act(() => result.current.send('one'));
    expect(result.current.pending).toBe(true);

    act(() => result.current.send('two'));
    expect(postChatMock).toHaveBeenCalledTimes(1);
    expect(result.current.state.messages).toEqual([{ role: 'user', content: 'one' }]);

    await act(async () => call.resolve(reply('ok')));
    expect(result.current.pending).toBe(false);
  });

  it('keeps the user message and sets the error after a failure', async () => {
    const { result } = setup('a');
    const call = deferNextCall();
    act(() => result.current.send('hello'));
    const err = new ApiError({ kind: 'bad_gateway', message: 'boom' });
    await act(async () => call.reject(err));

    expect(result.current.state.messages).toEqual([{ role: 'user', content: 'hello' }]);
    expect(result.current.error).toBe(err);
    expect(result.current.pending).toBe(false);
  });

  it('discards a successful response whose tag is stale', async () => {
    const { result, rerender, onDesignUpdated } = setup('a');
    const call = deferNextCall();
    act(() => result.current.send('hello'));

    rerender({ id: 'b' });
    rerender({ id: 'a' });
    await act(async () => call.resolve(reply('late', { id: 'a' } as Design)));

    expect(result.current.state.messages).toEqual([]);
    expect(result.current.error).toBeNull();
    expect(result.current.pending).toBe(false);
    expect(onDesignUpdated).not.toHaveBeenCalled();
  });

  it('discards a failed response whose tag is stale', async () => {
    const { result, rerender } = setup('a');
    const call = deferNextCall();
    act(() => result.current.send('hello'));

    rerender({ id: 'b' });
    await act(async () => call.reject(new ApiError({ kind: 'network', message: 'x' })));

    expect(result.current.error).toBeNull();
    expect(result.current.state.messages).toEqual([]);
  });

  it('applies a current response and calls onDesignUpdated with the design', async () => {
    const { result, onDesignUpdated } = setup('a');
    const call = deferNextCall();
    const design = { id: 'a' } as Design;
    act(() => result.current.send('hello'));
    await act(async () => call.resolve(reply('hi', design)));
    expect(onDesignUpdated).toHaveBeenCalledWith(design);
  });
});
