// Feature: demo-protection. The Claude client reports token usage only when the SDK gives numbers.
// **Validates: Requirements 4.2, 4.3**
import { describe, expect, it, vi } from 'vitest';
import { AnthropicClaudeClient, type AnthropicLike } from './client.js';

const params = {
  system: 'sys',
  messages: [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'hi' }] }],
  tools: [],
};

function clientFor(result: Record<string, unknown>) {
  const create = vi.fn(async () => result as { content: unknown[] });
  const sdk: AnthropicLike = { messages: { create } };
  return new AnthropicClaudeClient({ apiKey: 'k', model: 'm', sdk });
}

const content = [{ type: 'text', text: 'hello' }];

describe('AnthropicClaudeClient usage', () => {
  it('returns usage when input_tokens and output_tokens are numbers', async () => {
    const res = await clientFor({
      content,
      usage: { input_tokens: 120, output_tokens: 45 },
    }).send(params);
    expect(res).toHaveProperty('usage', { inputTokens: 120, outputTokens: 45 });
  });

  it('omits usage when the response has none', async () => {
    const res = await clientFor({ content }).send(params);
    expect(res).not.toHaveProperty('usage');
  });

  it('omits usage when a token count is missing or not a number', async () => {
    for (const usage of [
      { input_tokens: 10 },
      { output_tokens: 10 },
      { input_tokens: '10', output_tokens: 5 },
      { input_tokens: 10, output_tokens: Number.NaN },
      { input_tokens: null, output_tokens: null },
    ]) {
      const res = await clientFor({ content, usage }).send(params);
      expect(res).not.toHaveProperty('usage');
    }
  });
});
