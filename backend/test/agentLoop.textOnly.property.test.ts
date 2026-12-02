import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { runAgentLoop } from '../src/agent/loop.js';
import { FakeClaudeClient, FakeMcpClient, response, textBlock } from './helpers/fakes.js';

describe('agent loop text-only responses', () => {
  // Feature: groundskeeper-backend, Property 9: A tool-call batch with no requests ends the loop with the concatenated text
  // **Validates: Requirements 7.6**
  it('Feature: groundskeeper-backend, Property 9: text-only response ends loop with concatenated text', async () => {
    await fc.assert(
      fc.asyncProperty(
        // Non-blank joined text only: blank replies are replaced by a fallback (empty-chat-reply fix).
        fc
          .array(fc.string(), { minLength: 1, maxLength: 6 })
          .filter((texts) => texts.join('').trim().length > 0),
        fc.integer({ min: 1, max: 10 }),
        async (texts, roundLimit) => {
          const claude = new FakeClaudeClient([response(...texts.map(textBlock))]);
          const mcp = new FakeMcpClient();
          const result = await runAgentLoop({
            designId: 'd1',
            systemPrompt: 'sys',
            messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
            claude,
            mcp,
            tools: [],
            roundLimit,
          });
          expect(result.finalText).toBe(texts.join(''));
          expect(result.toolCalls).toEqual([]);
          expect(claude.calls.length).toBe(1);
          expect(mcp.calls.length).toBe(0);
        },
      ),
      { numRuns: 100 },
    );
  });
});
