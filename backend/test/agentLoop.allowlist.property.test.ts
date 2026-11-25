import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { runAgentLoop } from '../src/agent/loop.js';
import type { ClaudeToolDef } from '../src/claude/types.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock, toolUse } from './helpers/fakes.js';

// Feature: groundskeeper-backend, Property 22: Tools that were not offered are never executed
// **Validates: Requirements 7.14, 11.8**
describe('Feature: groundskeeper-backend, Property 22: Tools that were not offered are never executed', () => {
  const nameArb = fc.stringMatching(/^[a-z_]{1,12}$/);

  it('never calls MCP for un-offered tools, reports the error, records it, and continues', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uniqueArray(nameArb, { minLength: 2, maxLength: 8 }),
        fc.integer({ min: 1, max: 7 }),
        fc.array(fc.boolean(), { minLength: 1, maxLength: 8 }),
        fc.dictionary(fc.constantFrom('a', 'b', 'c'), fc.integer()),
        async (names, split, picks, args) => {
          const cut = Math.min(split, names.length - 1);
          const offeredNames = names.slice(0, cut);
          const foreignNames = names.slice(cut);
          const tools: ClaudeToolDef[] = offeredNames.map((n) => ({
            name: n,
            description: n,
            input_schema: { type: 'object' },
          }));
          const requested = picks.map((offered, i) =>
            offered
              ? offeredNames[i % offeredNames.length]!
              : foreignNames[i % foreignNames.length]!,
          );
          const uses = requested.map((n, i) => toolUse(`id${i}`, n, { ...args }));

          const claude = new FakeClaudeClient([response(...uses), response(textBlock('done'))]);
          const mcp = new FakeMcpClient(() => okResult());
          const result = await runAgentLoop({
            designId: 'd1',
            systemPrompt: 's',
            messages: [{ role: 'user', content: [textBlock('hi')] }],
            claude,
            mcp,
            tools,
          });

          const offeredSet = new Set(offeredNames);
          // MCP only saw offered tools
          expect(mcp.calls.map((c) => c.name)).toEqual(requested.filter((n) => offeredSet.has(n)));
          // Records for every request, in order
          expect(result.toolCalls.map((c) => c.name)).toEqual(requested);
          result.toolCalls.forEach((rec, i) => {
            expect(rec.arguments).toEqual(args);
            expect(rec.status).toBe(offeredSet.has(requested[i]!) ? 'ok' : 'error');
          });
          // tool_result blocks sent to Claude
          const last = claude.calls[1]!.messages.at(-1)!;
          expect(last.role).toBe('user');
          last.content.forEach((b, i) => {
            if (b.type !== 'tool_result') throw new Error('expected tool_result');
            expect(b.tool_use_id).toBe(`id${i}`);
            if (offeredSet.has(requested[i]!)) {
              expect(b.is_error).toBeUndefined();
            } else {
              expect(b.is_error).toBe(true);
              expect(b.content).toBe(`Tool ${requested[i]} is not available`);
            }
          });
          expect(result.finalText).toBe('done');
        },
      ),
      { numRuns: 100 },
    );
  });
});
