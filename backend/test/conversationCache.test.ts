import { describe, expect, it } from 'vitest';

import { runAgentLoop } from '../src/agent/loop.js';
import { AnthropicClaudeClient, type AnthropicLike } from '../src/claude/client.js';
import type { ClaudeMessage, ClaudeToolDef } from '../src/claude/types.js';
import { FakeMcpClient, okResult } from './helpers/fakes.js';

const EPHEMERAL = { type: 'ephemeral' };
const tools: ClaudeToolDef[] = [
  { name: 'a_tool', description: 'a', input_schema: { type: 'object' } },
  { name: 'z_tool', description: 'z', input_schema: { type: 'object' } },
];

type Body = {
  system: Array<Record<string, unknown>>;
  messages: Array<{ role: string; content: Array<Record<string, unknown>> }>;
  tools: Array<Record<string, unknown>>;
};

/** Counts every cache_control anywhere in a request body. */
function countBreakpoints(body: unknown): number {
  return (JSON.stringify(body).match(/"cache_control"/g) ?? []).length;
}

/** Fake SDK: records a deep copy of each request body; replies with tool_use for `toolRounds` rounds, then text. */
function recordingSdk(toolRounds: number) {
  const bodies: Body[] = [];
  const sdk: AnthropicLike = {
    messages: {
      async create(body) {
        bodies.push(structuredClone(body) as unknown as Body);
        const n = bodies.length;
        if (n <= toolRounds) {
          return {
            content: [{ type: 'tool_use', id: `tu_${n}`, name: 'a_tool', input: {} }],
            stop_reason: 'tool_use',
          };
        }
        return { content: [{ type: 'text', text: 'done' }], stop_reason: 'end_turn' };
      },
    },
  };
  return { sdk, bodies };
}

const history = (): ClaudeMessage[] => [
  { role: 'user', content: [{ type: 'text', text: 'first' }] },
  { role: 'assistant', content: [{ type: 'text', text: 'reply' }] },
  { role: 'user', content: [{ type: 'text', text: 'second' }] },
];

async function run(toolRounds: number, messages = history()) {
  const { sdk, bodies } = recordingSdk(toolRounds);
  const claude = new AnthropicClaudeClient({ apiKey: 'k', model: 'm', sdk });
  const result = await runAgentLoop({
    designId: 'D',
    systemPrompt: 'sys',
    messages,
    claude,
    mcp: new FakeMcpClient(() => okResult('ok')),
    tools,
    roundLimit: 30,
  });
  return { bodies, result, messages };
}

function markedMessageBlocks(body: Body): Array<{ message: number; block: number }> {
  const out: Array<{ message: number; block: number }> = [];
  body.messages.forEach((m, mi) =>
    m.content.forEach((b, bi) => {
      if ('cache_control' in b) out.push({ message: mi, block: bi });
    }),
  );
  return out;
}

describe('conversation cache breakpoints', () => {
  it('round 1 marks the system prompt and the last tool only', async () => {
    const { bodies } = await run(2);
    const first = bodies[0]!;
    expect(first.system[0]).toMatchObject({ cache_control: EPHEMERAL });
    expect(first.tools[0]).not.toHaveProperty('cache_control');
    expect(first.tools[1]).toMatchObject({ name: 'z_tool', cache_control: EPHEMERAL });
    expect(markedMessageBlocks(first)).toEqual([]);
    expect(countBreakpoints(first)).toBe(2);
  });

  it('round 2 and later also mark the last block of the last message, and only that one', async () => {
    const { bodies } = await run(3);
    expect(bodies).toHaveLength(4);
    for (const body of bodies.slice(1)) {
      const lastIndex = body.messages.length - 1;
      const last = body.messages[lastIndex]!;
      expect(markedMessageBlocks(body)).toEqual([{ message: lastIndex, block: last.content.length - 1 }]);
      expect(last.content[last.content.length - 1]).toMatchObject({ cache_control: EPHEMERAL });
      expect(body.system[0]).toMatchObject({ cache_control: EPHEMERAL });
      expect(body.tools[1]).toMatchObject({ cache_control: EPHEMERAL });
      expect(countBreakpoints(body)).toBe(3);
    }
  });

  it('marks the last block when the last message has several tool_result blocks', async () => {
    const { sdk, bodies } = recordingSdk(0);
    const claude = new AnthropicClaudeClient({ apiKey: 'k', model: 'm', sdk });
    await claude.send({
      system: 's',
      tools,
      cacheLastMessage: true,
      messages: [
        { role: 'user', content: [{ type: 'text', text: 'x' }] },
        { role: 'assistant', content: [{ type: 'text', text: 'y' }] },
        {
          role: 'user',
          content: [
            { type: 'tool_result', tool_use_id: 'a', content: '1' },
            { type: 'tool_result', tool_use_id: 'b', content: '2' },
          ],
        },
      ],
    });
    expect(markedMessageBlocks(bodies[0]!)).toEqual([{ message: 2, block: 1 }]);
  });

  it('never sends more than 4 breakpoints, even over many rounds and with stale markers in the input', async () => {
    const stale = history();
    // Simulate markers left on older messages by an earlier round.
    for (const m of stale) {
      for (const b of m.content) (b as unknown as Record<string, unknown>).cache_control = EPHEMERAL;
    }
    const { bodies } = await run(12, stale);
    expect(bodies).toHaveLength(13);
    for (const body of bodies) expect(countBreakpoints(body)).toBeLessThanOrEqual(4);
    for (const body of bodies.slice(1)) {
      // Only the last message block carries a marker; older messages are clean.
      expect(markedMessageBlocks(body)).toHaveLength(1);
    }
    expect(markedMessageBlocks(bodies[0]!)).toHaveLength(0);
  });

  it('leaves the conversation held by the loop and the result free of cache_control', async () => {
    const { result, messages } = await run(3);
    expect(JSON.stringify(messages)).not.toContain('cache_control');
    expect(JSON.stringify(result)).not.toContain('cache_control');
  });
});
