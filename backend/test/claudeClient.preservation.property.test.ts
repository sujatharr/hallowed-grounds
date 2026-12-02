import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runAgentLoop, blankReplyFallback, CUT_OFF_MESSAGE } from '../src/agent/loop.js';
import { AnthropicClaudeClient, type AnthropicLike } from '../src/claude/client.js';
import { ClaudeClientError, type ClaudeContentBlock } from '../src/claude/types.js';
import { FakeClaudeClient, FakeMcpClient, response, textBlock, toolUse } from './helpers/fakes.js';

/**
 * Preservation (groundskeeper-behaviour, Property 5 and 3.10). Written on UNFIXED code; must pass
 * before and after the fix.
 *
 * **Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.10**
 */

const API_KEY = 'sk-ant-SECRET-key-123';
const params = {
  system: 'sys',
  messages: [{ role: 'user' as const, content: [{ type: 'text' as const, text: 'hi' }] }],
  tools: [{ name: 't', description: 'd', input_schema: { type: 'object' } }],
};

let lines: string[];

beforeEach(() => {
  lines = [];
  vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
    lines.push(String(chunk));
    return true;
  }) as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function clientFor(content: unknown[], stop_reason?: string | null) {
  const sdk: AnthropicLike = {
    messages: { create: async () => ({ content, ...(stop_reason === undefined ? {} : { stop_reason }) }) },
  };
  return new AnthropicClaudeClient({ apiKey: API_KEY, model: 'm', sdk });
}

const textArb = fc.string({ maxLength: 40 }).map((text) => ({ type: 'text' as const, text }));
const toolArb = fc
  .record({
    id: fc.string({ minLength: 1, maxLength: 12 }),
    name: fc.string({ minLength: 1, maxLength: 12 }),
    input: fc.dictionary(fc.string({ maxLength: 6 }).filter((k) => k !== '__proto__'), fc.oneof(fc.integer(), fc.string({ maxLength: 8 }), fc.boolean())),
  })
  .map((r) => ({ type: 'tool_use' as const, ...r }));

describe('Preservation: mapContent of text and tool_use blocks (3.1)', () => {
  it('maps any sequence of text and tool_use blocks to identical blocks in the same order', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(fc.oneof(textArb, toolArb), { maxLength: 8 }), async (blocks) => {
        const res = await clientFor(blocks, 'end_turn').send(params);
        expect(res.content).toEqual(blocks);
        expect(res.stopReason).toBe('end_turn');
      }),
      { numRuns: 60 },
    );
  });

  it('gives {} for a tool_use whose input is missing or not an object, and omits stopReason when absent', async () => {
    const res = await clientFor([
      { type: 'tool_use', id: 'a', name: 'n' },
      { type: 'tool_use', id: 'b', name: 'n', input: 'str' },
    ]).send(params);
    expect(res.content).toEqual([
      { type: 'tool_use', id: 'a', name: 'n', input: {} },
      { type: 'tool_use', id: 'b', name: 'n', input: {} },
    ]);
    expect('stopReason' in res).toBe(false);
  });
});

describe('Preservation: failures, max_tokens, empty turn (3.2, 3.3, 3.4)', () => {
  it('throws ClaudeClientError with only name and status, never the SDK message', async () => {
    await fc.assert(
      fc.asyncProperty(fc.option(fc.integer({ min: 400, max: 599 }), { nil: undefined }), async (status) => {
        const sdk: AnthropicLike = {
          messages: {
            create: async () => {
              const e = new Error(`boom ${API_KEY} MESSAGE-DETAIL`) as Error & { status?: number };
              if (status !== undefined) e.status = status;
              throw e;
            },
          },
        };
        const c = new AnthropicClaudeClient({ apiKey: API_KEY, model: 'm', sdk });
        const err = await c.send(params).catch((e: unknown) => e);
        expect(err).toBeInstanceOf(ClaudeClientError);
        expect((err as Error).message).toBe(
          `Claude request failed: Error${status === undefined ? '' : ` (status ${status})`}`,
        );
        expect(lines.join('')).not.toContain(API_KEY);
      }),
      { numRuns: 30 },
    );
  });

  it('passes max_tokens through and the loop shows the existing cut-off message', async () => {
    const res = await clientFor([{ type: 'text', text: 'partial' }], 'max_tokens').send(params);
    expect(res.stopReason).toBe('max_tokens');
    const out = await runAgentLoop({
      designId: 'd1',
      systemPrompt: 's',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
      claude: new FakeClaudeClient([{ content: res.content, stopReason: 'max_tokens' }]),
      mcp: new FakeMcpClient(),
      tools: [],
    });
    expect(out.finalText).toBe(CUT_OFF_MESSAGE);
    expect(out.stopReason).toBe('max_tokens');
  });

  it('a real empty turn gives the existing fallback text', async () => {
    expect(blankReplyFallback([])).toBe(
      'I did not have anything to say this time, and I made no changes. Please try asking again.',
    );
    for (const content of [[], [{ type: 'thinking', thinking: 'x' }]]) {
      const res = await clientFor(content, 'end_turn').send(params);
      expect(res.content).toEqual([]);
      const out = await runAgentLoop({
        designId: 'd1',
        systemPrompt: 's',
        messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
        claude: new FakeClaudeClient([res]),
        mcp: new FakeMcpClient(),
        tools: [],
      });
      expect(out.finalText).toBe(blankReplyFallback([]));
      expect(out.toolCalls).toEqual([]);
    }
  });
});

describe('Preservation: no new INFO lines in normal MCP operation, no secrets (3.10)', () => {
  it('a normal agent loop with a working MCP emits no INFO line and no message content', async () => {
    await fc.assert(
      fc.asyncProperty(fc.string({ minLength: 3, maxLength: 30 }), async (secretText) => {
        lines.length = 0;
        const blocks: ClaudeContentBlock[] = [toolUse('t1', 'get_design', { design_id: 'd1' })];
        const out = await runAgentLoop({
          designId: 'd1',
          systemPrompt: 's',
          messages: [{ role: 'user', content: [{ type: 'text', text: secretText }] }],
          claude: new FakeClaudeClient([response(...blocks), response(textBlock('done'))]),
          mcp: new FakeMcpClient(),
          tools: [{ name: 'get_design', description: '', input_schema: { type: 'object' } }],
        });
        expect(out.finalText).toBe('done');
        expect(lines.filter((l) => l.includes('INFO'))).toEqual([]);
        expect(lines.join('')).not.toContain(API_KEY);
      }),
      { numRuns: 20 },
    );
  });

  it('a failing Claude request logs nothing containing the API key', async () => {
    const sdk: AnthropicLike = {
      messages: {
        create: async () => {
          throw new Error(`bad ${API_KEY}`);
        },
      },
    };
    await new AnthropicClaudeClient({ apiKey: API_KEY, model: 'm', sdk }).send(params).catch(() => undefined);
    expect(lines.join('')).not.toContain(API_KEY);
  });
});
