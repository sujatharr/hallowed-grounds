/**
 * Bug condition exploration tests for the empty-chat-reply bugfix (Bug 1, backend).
 * These MUST FAIL on unfixed code. Do not weaken them.
 *
 * **Validates: Requirements 1.1, 1.2, 1.3, 2.1, 2.2, 2.3, 2.8**
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../src/config.js';
import { AnthropicClaudeClient, type AnthropicLike } from '../src/claude/client.js';
import type { ClaudeResponse } from '../src/claude/types.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import type { McpToolDef } from '../src/mcp/types.js';
import {
  FakeClaudeClient,
  FakeMcpClient,
  okResult,
  response,
  textBlock,
  toolUse,
  type ClaudeScriptStep,
} from './helpers/fakes.js';

const DESIGN = { id: 'd1', name: 'Plot', beds: [] };
const schema = { type: 'object', properties: {} };
const mcpToolDefs: McpToolDef[] = ['create_design', 'list_designs', 'get_design', 'add_bed', 'remove_item'].map(
  (name) => ({ name, description: name, inputSchema: schema }),
);
const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);

function setup(script: ClaudeScriptStep[], repeatLast = false) {
  const claude = new FakeClaudeClient(script, repeatLast);
  const mcp = new FakeMcpClient(() => okResult(JSON.stringify(DESIGN)), mcpToolDefs);
  const app = buildApp({ mcp, claude, tools });
  const post = () =>
    app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ designId: 'd1', messages: [{ role: 'user', content: 'hello' }] }),
    });
  return { claude, mcp, post };
}

const withStop = (r: ClaudeResponse, stopReason: string): ClaudeResponse =>
  ({ ...r, stopReason }) as ClaudeResponse;

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Bug 1: backend returns blank or unhelpful replies', () => {
  it.each([
    ['no content blocks', response()],
    ['whitespace text', response(textBlock('   \n '))],
    ['empty text', response(textBlock(''))],
  ])('returns a non-blank reply of at most 20000 chars for %s', async (_l, step) => {
    const { post } = setup([step]);
    const res = await post();
    expect(res.status).toBe(200);
    const out = (await res.json()) as { reply: string };
    expect(out.reply.trim().length).toBeGreaterThan(0);
    expect(out.reply.length).toBeLessThanOrEqual(20000);
  });

  it('on max_tokens runs no tool, replies with the cut-off sentence and keeps earlier tool calls', async () => {
    const { post, mcp } = setup([
      response(toolUse('t1', 'add_bed', { design_id: 'd1', x: 1 })),
      withStop(response(toolUse('t2', 'add_bed', { design_id: 'd1', x: 2 })), 'max_tokens'),
    ]);
    const res = await post();
    const out = (await res.json()) as { reply: string; toolCalls: { name: string }[] };
    const addBedCalls = mcp.calls.filter((c) => c.name === 'add_bed');
    expect(addBedCalls).toHaveLength(1); // only t1; the truncated t2 must not run
    expect(out.reply).toBe('My reply was cut off — try asking for one thing at a time');
    expect(out.toolCalls).toHaveLength(1);
  });

  it('at the round limit replies in plain words and returns every tool call', async () => {
    const { post } = setup([response(toolUse('t', 'add_bed', { design_id: 'd1' }))], true);
    const res = await post();
    const out = (await res.json()) as { reply: string; toolCalls: unknown[] };
    expect(out.reply).toContain("I ran out of steps before finishing — here's what I did so far:");
    expect(out.reply).not.toContain('Round_Limit');
    // designer-efficiency: default Round_Limit raised from 8 to 30 (demo-protection 2.12 superseded).
    expect(out.toolCalls).toHaveLength(29); // rounds 1..29 execute tools; round 30 hits the limit
  });

  it('writes one INFO line per turn with stop reason, rounds and tool-call count, and no content', async () => {
    const writes: string[] = [];
    vi.spyOn(process.stderr, 'write').mockImplementation(((chunk: unknown) => {
      writes.push(String(chunk));
      return true;
    }) as typeof process.stderr.write);
    const { post } = setup([withStop(response(textBlock('SECRET-REPLY-TEXT')), 'end_turn')]);
    await post();
    const info = writes.filter((l) => l.includes('INFO'));
    expect(info).toHaveLength(2);
    const turn = info.find((l) => l.includes('INFO chat turn'));
    expect(turn).toBeDefined();
    expect(turn).toMatch(/end_turn/);
    expect(turn).toMatch(/rounds/i);
    expect(turn).toMatch(/tool_calls/i);
    expect(turn).not.toContain('SECRET-REPLY-TEXT');
    expect(turn).not.toContain('hello');
    const chatLog = info.find((l) => l.includes('INFO chat ') && !l.includes('INFO chat turn'));
    expect(chatLog).toBeDefined();
    expect(chatLog).toContain('time=');
    expect(chatLog).toContain('ip=');
    expect(chatLog).toContain('design=');
    expect(chatLog).toContain('rounds=');
  });

  it('still returns 502 (never an empty 200) when the model call fails', async () => {
    const { post } = setup([new Error('boom')]);
    const res = await post();
    expect(res.status).toBe(502);
  });
});

describe('Bug 1: AnthropicClaudeClient token cap and stop reason', () => {
  it('sends max_tokens 8192 and forwards stop_reason as stopReason', async () => {
    const create = vi.fn(
      async (_body: Record<string, unknown>, _options?: { timeout?: number }) =>
        ({ content: [], stop_reason: 'max_tokens' }) as { content: unknown[] },
    );
    const sdk: AnthropicLike = { messages: { create } };
    const client = new AnthropicClaudeClient({ apiKey: 'k', model: 'm', sdk });
    const res = (await client.send({ system: 's', messages: [], tools: [] })) as ClaudeResponse & {
      stopReason?: string;
    };
    expect(create.mock.calls[0]![0]).toMatchObject({ max_tokens: 8192 });
    expect(res.stopReason).toBe('max_tokens');
  });
});
