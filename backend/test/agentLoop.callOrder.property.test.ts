import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { runAgentLoop } from '../src/agent/loop.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock, toolUse } from './helpers/fakes.js';
import type { ClaudeResponse, ClaudeToolDef } from '../src/claude/types.js';

const DESIGN_ID = 'design-1';
const TOOL_NAMES = ['add_bed', 'remove_item', 'get_design', 'create_design'];
const tools: ClaudeToolDef[] = TOOL_NAMES.map((name) => ({
  name,
  description: name,
  input_schema: { type: 'object' },
}));

const argsArb = fc.dictionary(
  fc.stringMatching(/^k_[a-z0-9]{1,6}$/),
  fc.jsonValue(),
  { maxKeys: 4 },
) as fc.Arbitrary<Record<string, unknown>>;

const callArb = fc.record({
  name: fc.constantFrom(...TOOL_NAMES),
  args: argsArb,
  withDesignId: fc.boolean(),
});

// Each inner array is one Round of tool_use blocks.
const roundsArb = fc.array(fc.array(callArb, { minLength: 1, maxLength: 4 }), { minLength: 1, maxLength: 5 });

describe('agent loop call order', () => {
  it('Feature: groundskeeper-backend, Property 7: tool calls are executed once each, in request order, with unchanged arguments', async () => {
    // **Validates: Requirements 7.2**
    await fc.assert(
      fc.asyncProperty(roundsArb, async (rounds) => {
        let n = 0;
        const expected: { name: string; args: Record<string, unknown> }[] = [];
        const script: ClaudeResponse[] = rounds.map((round) =>
          response(
            ...round.map((c) => {
              const args = c.withDesignId ? { ...c.args, design_id: DESIGN_ID } : c.args;
              expected.push({ name: c.name, args });
              return toolUse(`tu_${n++}`, c.name, args);
            }),
          ),
        );
        script.push(response(textBlock('done')));

        const claude = new FakeClaudeClient(script);
        const mcp = new FakeMcpClient(() => okResult());
        const result = await runAgentLoop({
          designId: DESIGN_ID,
          systemPrompt: 'sys',
          messages: [{ role: 'user', content: [textBlock('hi')] }],
          claude,
          mcp,
          tools,
        });

        expect(mcp.calls).toEqual(expected);
        expect(result.toolCalls.map((t) => ({ name: t.name, args: t.arguments }))).toEqual(expected);
        expect(result.finalText).toBe('done');
      }),
      { numRuns: 100 },
    );
  });
});
