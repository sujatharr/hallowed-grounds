import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { runAgentLoop, roundLimitMessage } from '../src/agent/loop.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock, toolUse } from './helpers/fakes.js';

// Feature: groundskeeper-backend, Property 11: The Round_Limit stops the loop without a further Round
// **Validates: Requirements 7.8, 11.5**
describe('Feature: groundskeeper-backend, Property 11: The Round_Limit stops the loop without a further Round', () => {
  const toolUsesArb = fc.array(
    fc.record({
      name: fc.constantFrom('add_bed', 'remove_item', 'get_design'),
      input: fc.dictionary(fc.constantFrom('x', 'y', 'kind'), fc.integer({ min: 0, max: 100 })),
    }),
    { minLength: 1, maxLength: 3 },
  );
  // designer-efficiency: the default Round_Limit was raised from 8 to 30 (demo-protection 2.12 superseded).
  const roundsArb = fc.array(toolUsesArb, { minLength: 30, maxLength: 30 });

  it('calls Claude exactly 30 times, returns the Round_Limit message, records executed calls in order', async () => {
    await fc.assert(
      fc.asyncProperty(roundsArb, fc.string(), async (rounds, extraText) => {
        let n = 0;
        const script = rounds.map((uses) =>
          response(textBlock(extraText), ...uses.map((u) => toolUse(`id${n++}`, u.name, u.input))),
        );
        // Extra step: if the loop wrongly started a 31st Round it would consume this.
        script.push(response(textBlock('thirty-first')));
        const claude = new FakeClaudeClient(script);
        const mcp = new FakeMcpClient(() => okResult());
        const tools = ['add_bed', 'remove_item', 'get_design'].map((name) => ({
          name,
          description: name,
          input_schema: { type: 'object' },
        }));

        const result = await runAgentLoop({
          designId: 'd1',
          systemPrompt: 'sys',
          messages: [{ role: 'user', content: [textBlock('hi')] }],
          claude,
          mcp,
          tools,
        });

        expect(claude.calls.length).toBe(30);
        expect(result.finalText).toBe(roundLimitMessage(result.toolCalls));
        // Tool calls executed (Rounds 1-29; the 30th Round's requests are not run).
        const executed = rounds.slice(0, 29).flat();
        expect(result.toolCalls.map((c) => c.name)).toEqual(executed.map((u) => u.name));
        expect(result.toolCalls.map((c) => c.arguments)).toEqual(executed.map((u) => u.input));
        expect(mcp.calls.map((c) => c.name)).toEqual(result.toolCalls.map((c) => c.name));
      }),
      { numRuns: 100 },
    );
  });
});
