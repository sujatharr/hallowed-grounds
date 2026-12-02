import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { runAgentLoop } from '../src/agent/loop.js';
import { FakeClaudeClient, FakeMcpClient, response, textBlock, toolUse } from './helpers/fakes.js';

// Feature: groundskeeper-backend, Property 8: Tool-result status reflects outcome, including thrown exceptions
// **Validates: Requirements 7.4, 7.5, 7.7**

type Outcome =
  | { kind: 'ok' }
  | { kind: 'isErrorFalse' }
  | { kind: 'isError' }
  | { kind: 'throw'; message: string };

const outcomeArb: fc.Arbitrary<Outcome> = fc.oneof(
  fc.constant<Outcome>({ kind: 'ok' }),
  fc.constant<Outcome>({ kind: 'isErrorFalse' }),
  fc.constant<Outcome>({ kind: 'isError' }),
  fc.string({ minLength: 1, maxLength: 20 }).map<Outcome>((message) => ({ kind: 'throw', message })),
);

describe('Property 8: tool-result status reflects outcome', () => {
  it('records status, error flag and continues after thrown exceptions', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(outcomeArb, { minLength: 1, maxLength: 6 }), async (outcomes) => {
        const designId = 'design-1';
        const tools = [{ name: 'tool', description: 'd', input_schema: { type: 'object' as const } }];
        const uses = outcomes.map((_, i) => toolUse(`id${i}`, 'tool', { design_id: designId, i }));
        const claude = new FakeClaudeClient([response(...uses), response(textBlock('done'))]);
        const mcp = new FakeMcpClient((_name, args) => {
          const o = outcomes[args.i as number];
          if (o.kind === 'throw') throw new Error(o.message);
          if (o.kind === 'isError') return { isError: true, content: [{ type: 'text', text: 'bad' }] };
          if (o.kind === 'isErrorFalse') return { isError: false, content: [{ type: 'text', text: 'fine' }] };
          return { content: [{ type: 'text', text: 'fine' }] };
        });

        const result = await runAgentLoop({
          designId,
          systemPrompt: 's',
          messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
          claude,
          mcp,
          tools,
        } as Parameters<typeof runAgentLoop>[0]);

        expect(result.finalText).toBe('done');
        expect(mcp.calls.length).toBe(outcomes.length);
        expect(result.toolCalls.length).toBe(outcomes.length);

        const lastMsg = claude.calls[1].messages[claude.calls[1].messages.length - 1];
        const blocks = lastMsg.content as Array<Record<string, unknown>>;
        expect(blocks.length).toBe(outcomes.length);

        outcomes.forEach((o, i) => {
          const isErr = o.kind === 'isError' || o.kind === 'throw';
          expect(result.toolCalls[i].status).toBe(isErr ? 'error' : 'ok');
          expect(blocks[i].tool_use_id).toBe(`id${i}`);
          if (isErr) expect(blocks[i].is_error).toBe(true);
          else expect(blocks[i].is_error ?? false).toBe(false);
          if (o.kind === 'throw') expect(blocks[i].content).toBe(o.message);
        });
      }),
      { numRuns: 100 },
    );
  });
});
