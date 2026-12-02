// Prompt caching: the request marks the system prompt and the last tool, and cache token counts are read back.
import { describe, expect, it, vi } from 'vitest';
import { AnthropicClaudeClient, type AnthropicLike } from './client.js';

const tools = [
  { name: 'a', description: 'first', input_schema: { type: 'object' } },
  { name: 'b', description: 'second', input_schema: { type: 'object' } },
  { name: 'c', description: 'last', input_schema: { type: 'object' } },
];
const messages = [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'hi' }] }];

function setup(result: Record<string, unknown> = { content: [] }) {
  const create = vi.fn(async (_body: Record<string, unknown>) => result as { content: unknown[] });
  const sdk: AnthropicLike = { messages: { create } };
  return { create, client: new AnthropicClaudeClient({ apiKey: 'k', model: 'm', sdk }) };
}

describe('prompt caching request body', () => {
  it('puts cache_control on the system prompt and on the last tool only', async () => {
    const { create, client } = setup();
    await client.send({ system: 'the system prompt', messages, tools });
    const body = create.mock.calls[0]![0] as { system: unknown; tools: Array<Record<string, unknown>> };
    expect(body.system).toEqual([
      { type: 'text', text: 'the system prompt', cache_control: { type: 'ephemeral' } },
    ]);
    expect(body.tools).toHaveLength(3);
    expect(body.tools[0]).not.toHaveProperty('cache_control');
    expect(body.tools[1]).not.toHaveProperty('cache_control');
    expect(body.tools[2]).toEqual({ ...tools[2], cache_control: { type: 'ephemeral' } });
  });

  it('does not change the caller\'s tool objects', async () => {
    const { client } = setup();
    await client.send({ system: 's', messages, tools });
    expect(tools[2]).not.toHaveProperty('cache_control');
  });

  it('sends an empty tool list as empty', async () => {
    const { create, client } = setup();
    await client.send({ system: 's', messages, tools: [] });
    expect((create.mock.calls[0]![0] as { tools: unknown[] }).tools).toEqual([]);
  });
});

describe('cache usage', () => {
  it('returns cache token counts when they are numbers', async () => {
    const { client } = setup({
      content: [],
      usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: 900, cache_creation_input_tokens: 40 },
    });
    const res = await client.send({ system: 's', messages, tools });
    expect(res.usage).toEqual({
      inputTokens: 10,
      outputTokens: 5,
      cacheReadInputTokens: 900,
      cacheCreationInputTokens: 40,
    });
  });

  it('omits cache counts when the API gives none or a non-number', async () => {
    const { client } = setup({
      content: [],
      usage: { input_tokens: 10, output_tokens: 5, cache_read_input_tokens: null },
    });
    const res = await client.send({ system: 's', messages, tools });
    expect(res.usage).toEqual({ inputTokens: 10, outputTokens: 5 });
  });
});
