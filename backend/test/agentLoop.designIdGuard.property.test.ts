import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { runAgentLoop } from '../src/agent/loop.js';
import { FakeClaudeClient, FakeMcpClient, response, textBlock, toolUse } from './helpers/fakes.js';

// Feature: groundskeeper-backend, Property 20: Tool calls aimed at another design are never executed
// **Validates: Requirements 7.12, 11.6**

const designIdArb = fc.string({ minLength: 1, maxLength: 12 });

type Kind = 'same' | 'none' | 'other';

const requestArb = (designId: string) =>
  fc.oneof(
    fc.constant<{ kind: Kind; value?: unknown }>({ kind: 'same', value: designId }),
    fc.constant<{ kind: Kind; value?: unknown }>({ kind: 'none' }),
    fc
      .oneof(
        designIdArb,
        fc.integer(),
        fc.constant(null),
        fc.boolean(),
        fc.constant(''),
      )
      .filter((v) => v !== designId)
      .map<{ kind: Kind; value?: unknown }>((value) => ({ kind: 'other', value })),
  );

describe('Property 20: design_id guard', () => {
  it('never calls MCP for a mismatched design_id and reports an error', async () => {
    await fc.assert(
      fc.asyncProperty(
        designIdArb.chain((designId) =>
          fc.tuple(fc.constant(designId), fc.array(requestArb(designId), { minLength: 1, maxLength: 6 })),
        ),
        async ([designId, reqs]) => {
          const tools = [{ name: 'tool', description: 'd', input_schema: { type: 'object' as const } }];
          const inputs = reqs.map((r, i) =>
            r.kind === 'none' ? { i } : { i, design_id: r.value },
          );
          const uses = inputs.map((input, i) => toolUse(`id${i}`, 'tool', input));
          const claude = new FakeClaudeClient([response(...uses), response(textBlock('done'))]);
          const mcp = new FakeMcpClient();

          const result = await runAgentLoop({
            designId,
            systemPrompt: 's',
            messages: [{ role: 'user', content: 'hi' }],
            claude,
            mcp,
            tools,
          });

          const expectedCalls = inputs.filter((_, i) => reqs[i].kind !== 'other');
          expect(mcp.calls.map((c) => c.args)).toEqual(expectedCalls);

          const msg = claude.calls[1].messages[claude.calls[1].messages.length - 1];
          const blocks = msg.content as Array<Record<string, unknown>>;
          expect(blocks.length).toBe(reqs.length);
          expect(result.toolCalls.length).toBe(reqs.length);

          reqs.forEach((r, i) => {
            expect(result.toolCalls[i].name).toBe('tool');
            expect(result.toolCalls[i].arguments).toEqual(inputs[i]);
            expect(blocks[i].tool_use_id).toBe(`id${i}`);
            if (r.kind === 'other') {
              expect(result.toolCalls[i].status).toBe('error');
              expect(blocks[i].is_error).toBe(true);
              expect(blocks[i].content).toBe(
                `You can only change the design in this conversation (${designId}).`,
              );
            } else {
              expect(result.toolCalls[i].status).toBe('ok');
              expect(blocks[i].is_error ?? false).toBe(false);
            }
          });
        },
      ),
      { numRuns: 100 },
    );
  });
});
