import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { runAgentLoop } from '../src/agent/loop.js';
import type { ClaudeContentBlock } from '../src/claude/types.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock, toolUse } from './helpers/fakes.js';

// Feature: groundskeeper-backend, Property 10: Later Rounds carry forward every prior Round's tool results, matched by id
// **Validates: Requirements 7.1, 7.3**

const TOOL_NAMES = ['get_design', 'add_bed', 'remove_item'];
const tools = TOOL_NAMES.map((name) => ({ name, description: '', input_schema: { type: 'object' } }));

// Each Round: 1..4 tool requests; ids are made unique below from round/index positions.
const roundsArb = fc.array(
  fc.array(
    fc.record({
      name: fc.constantFrom(...TOOL_NAMES),
      input: fc.dictionary(
        fc.string({ minLength: 1, maxLength: 6 }).filter((k) => k !== 'design_id'),
        fc.oneof(fc.string({ maxLength: 8 }), fc.integer()),
        { maxKeys: 3 },
      ),
      idSuffix: fc.string({ maxLength: 6 }),
    }),
    { minLength: 1, maxLength: 4 },
  ),
  { minLength: 2, maxLength: 6 },
);

type ToolResultBlock = Extract<ClaudeContentBlock, { type: 'tool_result' }>;

describe('Feature: groundskeeper-backend, Property 10: Later Rounds carry forward every prior Round\'s tool results, matched by id', () => {
  it('Round N (N>=2) contains one tool_result per prior tool request, in order, matched by id', async () => {
    await fc.assert(
      fc.asyncProperty(roundsArb, async (rounds) => {
        const idsByRound = rounds.map((r, ri) => r.map((u, ui) => `toolu_${ri}_${ui}_${u.idSuffix}`));
        const script = [
          ...rounds.map((r, ri) => response(...r.map((u, ui) => toolUse(idsByRound[ri][ui], u.name, u.input)))),
          response(textBlock('done')),
        ];
        const claude = new FakeClaudeClient(script);
        const mcp = new FakeMcpClient(() => okResult());

        const result = await runAgentLoop({
          designId: 'd1',
          systemPrompt: 'sys',
          messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
          claude,
          mcp,
          tools,
          roundLimit: 8,
        });

        expect(result.finalText).toBe('done');
        expect(claude.calls.length).toBe(rounds.length + 1);

        for (let n = 1; n < claude.calls.length; n++) {
          const sentIds = claude.calls[n].messages
            .flatMap((m) => (Array.isArray(m.content) ? m.content : []))
            .filter((b): b is ToolResultBlock => b.type === 'tool_result')
            .map((b) => b.tool_use_id);
          const expectedIds = idsByRound.slice(0, n).flat();
          expect(sentIds).toEqual(expectedIds);
        }
      }),
      { numRuns: 100 },
    );
  });
});
