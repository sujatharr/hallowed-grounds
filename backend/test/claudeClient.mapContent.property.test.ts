import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AnthropicClaudeClient, type AnthropicLike } from '../src/claude/client.js';

/**
 * Bug 1 exploration (groundskeeper-behaviour). These tests encode the expected behaviour and
 * MUST FAIL on unfixed code: no INFO `claude_response` line is written today.
 *
 * **Validates: Requirements 1.1, 1.2, 2.1, 2.2**
 */

const API_KEY = 'sk-ant-SECRET-key-123';
const TEXT_SECRET = 'TEXT-SECRET-zzz';
const INPUT_SECRET = 'INPUT-SECRET-zzz';
const ID_SECRET = 'toolu_ID-SECRET-zzz';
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

function clientFor(content: unknown[], stop_reason: string | null = 'end_turn') {
  const sdk: AnthropicLike = { messages: { create: async () => ({ content, stop_reason }) } };
  return new AnthropicClaudeClient({ apiKey: API_KEY, model: 'm', sdk });
}

const infoLine = () => lines.find((l) => l.includes('INFO claude_response'));

const thinking = { type: 'thinking', thinking: TEXT_SECRET };
const text = { type: 'text', text: 'hello' };
const toolUse = { type: 'tool_use', id: ID_SECRET, name: 'add_bed', input: { note: INPUT_SECRET } };
const badText = { type: 'text', text: 12345 };

describe('Bug 1: mapContent keeps usable content and logs diagnostics', () => {
  const cases: Array<{ label: string; content: unknown[]; kept: unknown[]; dropped: string }> = [
    { label: '[thinking]', content: [thinking], kept: [], dropped: 'thinking' },
    { label: '[thinking, text]', content: [thinking, text], kept: [{ type: 'text', text: 'hello' }], dropped: 'thinking' },
    {
      label: '[thinking, tool_use]',
      content: [thinking, toolUse],
      kept: [{ type: 'tool_use', id: ID_SECRET, name: 'add_bed', input: { note: INPUT_SECRET } }],
      dropped: 'thinking',
    },
    { label: '[text with non-string text]', content: [badText], kept: [], dropped: 'text' },
  ];

  for (const c of cases) {
    it(`${c.label}: keeps usable content and writes an INFO line with stop_reason and dropped_types`, async () => {
      const res = await clientFor(c.content).send(params);
      expect(res.content).toEqual(c.kept);
      const line = infoLine();
      expect(line).toBeDefined();
      expect(line).toContain('stop_reason=end_turn');
      expect(line).toContain(`dropped_types=${c.dropped}`);
    });
  }

  it('logs stop_reason=none when the response has no stop_reason', async () => {
    await clientFor([thinking], null).send(params);
    expect(infoLine()).toContain('stop_reason=none');
  });

  it('property: logged dropped_types equal the dropped block types, and no content, ids or key are logged', async () => {
    const block = fc.constantFrom<unknown>(thinking, text, toolUse, badText, { type: 'redacted_thinking', data: TEXT_SECRET });
    await fc.assert(
      fc.asyncProperty(fc.array(block, { maxLength: 6 }), async (content) => {
        lines.length = 0;
        await clientFor(content, 'end_turn').send(params);
        const line = infoLine();
        expect(line).toBeDefined();
        const dropped = content
          .filter((b) => {
            const o = b as { type: string; text?: unknown };
            return !((o.type === 'text' && typeof o.text === 'string') || o.type === 'tool_use');
          })
          .map((b) => (b as { type: string }).type);
        if (dropped.length > 0) expect(line).toContain(`dropped_types=${dropped.join(',')}`);
        const all = lines.join('');
        for (const secret of [TEXT_SECRET, INPUT_SECRET, ID_SECRET, API_KEY, 'hello']) {
          expect(all).not.toContain(secret);
        }
      }),
      { numRuns: 30 },
    );
  });
});
