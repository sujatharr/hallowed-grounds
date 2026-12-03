import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AnthropicClaudeClient,
  CLAUDE_TIMEOUT_MS,
  MAX_TOKENS,
  type AnthropicLike,
} from '../src/claude/client.js';
import { ClaudeClientError } from '../src/claude/types.js';

const API_KEY = 'sk-ant-SECRET-key-123';
const params = {
  system: 'sys',
  messages: [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'hi' }] }],
  tools: [{ name: 't', description: 'd', input_schema: { type: 'object' } }],
};

function fakeSdk(result: () => Promise<{ content: unknown[] }>) {
  const create = vi.fn(
    (_body: Record<string, unknown>, _options?: { timeout?: number }) => result(),
  );
  const sdk: AnthropicLike = { messages: { create } };
  return { sdk, create };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('AnthropicClaudeClient', () => {
  it('maps text and tool_use blocks and drops other block types', async () => {
    const { sdk } = fakeSdk(async () => ({
      content: [
        { type: 'text', text: 'hello' },
        { type: 'tool_use', id: 'tu_1', name: 'add_bed', input: { x: 1 } },
        { type: 'thinking', thinking: 'ignored' },
      ],
    }));
    const client = new AnthropicClaudeClient({ apiKey: API_KEY, model: 'm', sdk });
    const res = await client.send(params);
    expect(res.content).toEqual([
      { type: 'text', text: 'hello' },
      { type: 'tool_use', id: 'tu_1', name: 'add_bed', input: { x: 1 } },
    ]);
  });

  it('sends max_tokens 8192, model, system, messages, tools and the 180 s default timeout', async () => {
    const { sdk, create } = fakeSdk(async () => ({ content: [] }));
    const client = new AnthropicClaudeClient({ apiKey: API_KEY, model: 'test-model', sdk });
    await client.send(params);
    await client.send(params);
    expect(MAX_TOKENS).toBe(8192);
    expect(CLAUDE_TIMEOUT_MS).toBe(180_000);
    for (const [body, options] of create.mock.calls) {
      expect(body).toMatchObject({
        model: 'test-model',
        max_tokens: 8192,
        // The system prompt and the last tool now carry cache_control (see client.cache.test.ts).
        system: [{ type: 'text', text: 'sys', cache_control: { type: 'ephemeral' } }],
        messages: params.messages,
        tools: [{ ...params.tools[0], cache_control: { type: 'ephemeral' } }],
      });
      expect(options).toEqual({ timeout: 180_000 });
    }
  });

  it('throws a ClaudeClientError that does not leak the API key on SDK failure', async () => {
    const { sdk } = fakeSdk(async () => {
      const e = new Error(`401 invalid x-api-key ${API_KEY}`) as Error & { status: number };
      e.status = 401;
      throw e;
    });
    const client = new AnthropicClaudeClient({ apiKey: API_KEY, model: 'm', sdk });
    const err = await client.send(params).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ClaudeClientError);
    const message = (err as Error).message;
    expect(message).not.toContain(API_KEY);
    expect(message).toContain('401');
  });

  it('fails with a ClaudeClientError when the default timeout elapses', async () => {
    vi.useFakeTimers();
    // Fake SDK that honours the timeout option the way the real SDK does.
    const create = vi.fn(
      (_body: Record<string, unknown>, options?: { timeout?: number }) =>
        new Promise<{ content: unknown[] }>((_resolve, reject) => {
          setTimeout(() => reject(new Error(`Request timed out ${API_KEY}`)), options?.timeout);
        }),
    );
    const client = new AnthropicClaudeClient({
      apiKey: API_KEY,
      model: 'm',
      sdk: { messages: { create } },
    });
    let settled = false;
    const p = client.send(params).catch((e: unknown) => {
      settled = true;
      return e;
    });
    await vi.advanceTimersByTimeAsync(CLAUDE_TIMEOUT_MS - 1);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const err = await p;
    expect(err).toBeInstanceOf(ClaudeClientError);
    expect((err as Error).message).not.toContain(API_KEY);
  });
});
