import { describe, it, expect } from 'vitest';
import { runAgentLoop, roundLimitMessage } from '../src/agent/loop.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../src/config.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import type { McpToolDef } from '../src/mcp/types.js';
import type { ClaudeMessage, ClaudeToolDef } from '../src/claude/types.js';
import {
  FakeClaudeClient,
  FakeMcpClient,
  errorResult,
  okResult,
  response,
  textBlock,
  toolUse,
} from './helpers/fakes.js';

const DESIGN_ID = 'design-1';
const tools: ClaudeToolDef[] = [
  { name: 'get_design', description: '', input_schema: { type: 'object' } },
  { name: 'add_bed', description: '', input_schema: { type: 'object' } },
  { name: 'remove_item', description: '', input_schema: { type: 'object' } },
];
const history: ClaudeMessage[] = [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }];

const run = (claude: FakeClaudeClient, mcp: FakeMcpClient, extra: { tools?: ClaudeToolDef[]; roundLimit?: number } = {}) =>
  runAgentLoop({
    designId: DESIGN_ID,
    systemPrompt: 'sys',
    messages: history,
    claude,
    mcp,
    tools: extra.tools ?? tools,
    roundLimit: extra.roundLimit,
  });

describe('runAgentLoop', () => {
  it('handles a single tool call followed by final text', async () => {
    const claude = new FakeClaudeClient([
      response(toolUse('t1', 'get_design', { design_id: DESIGN_ID })),
      response(textBlock('All done')),
    ]);
    const mcp = new FakeMcpClient(() => okResult('{"beds":[]}'));
    const result = await run(claude, mcp);

    expect(result.finalText).toBe('All done');
    expect(result.toolCalls).toEqual([
      { name: 'get_design', arguments: { design_id: DESIGN_ID }, status: 'ok' },
    ]);
    expect(mcp.calls).toEqual([{ name: 'get_design', args: { design_id: DESIGN_ID } }]);
    expect(claude.calls).toHaveLength(2);
    const second = claude.calls[1].messages;
    expect(second[second.length - 1]).toEqual({
      role: 'user',
      content: [{ type: 'tool_result', tool_use_id: 't1', content: '{"beds":[]}' }],
    });
  });

  it('executes two consecutive tool Rounds in order', async () => {
    const claude = new FakeClaudeClient([
      response(toolUse('a', 'get_design', { design_id: DESIGN_ID })),
      response(toolUse('b', 'add_bed', { design_id: DESIGN_ID, name: 'x' })),
      response(textBlock('finished')),
    ]);
    const mcp = new FakeMcpClient();
    const result = await run(claude, mcp);

    expect(mcp.calls.map((c) => c.name)).toEqual(['get_design', 'add_bed']);
    expect(result.toolCalls.map((c) => c.name)).toEqual(['get_design', 'add_bed']);
    expect(result.finalText).toBe('finished');
    expect(claude.calls).toHaveLength(3);
  });

  it('reports an isError result to Claude and records status error', async () => {
    const claude = new FakeClaudeClient([
      response(toolUse('e1', 'add_bed', { design_id: DESIGN_ID })),
      response(textBlock('sorry')),
    ]);
    const mcp = new FakeMcpClient(() => errorResult('boom'));
    const result = await run(claude, mcp);

    expect(result.toolCalls[0].status).toBe('error');
    const last = claude.calls[1].messages.at(-1)!;
    expect(last.content).toEqual([
      { type: 'tool_result', tool_use_id: 'e1', content: 'boom', is_error: true },
    ]);
    expect(result.finalText).toBe('sorry');
  });

  // designer-efficiency: the default Round_Limit was raised from 8 to 30 (demo-protection 2.12 superseded).
  it('stops at the default Round_Limit of 30 with the limit message', async () => {
    const claude = new FakeClaudeClient(
      [response(toolUse('loop', 'get_design', { design_id: DESIGN_ID }))],
      true,
    );
    const mcp = new FakeMcpClient();
    const result = await run(claude, mcp);

    expect(claude.calls).toHaveLength(30);
    expect(mcp.calls).toHaveLength(29);
    expect(result.finalText).toBe(roundLimitMessage(result.toolCalls));
    expect(result.finalText).toContain("I ran out of steps before finishing — here's what I did so far:");
    expect(result.finalText).not.toContain('Round_Limit');
    expect(result.toolCalls).toHaveLength(29);
  });

  it('rejects a mismatched design_id without calling MCP, and still calls with a matching one', async () => {
    const claude = new FakeClaudeClient([
      response(
        toolUse('bad', 'add_bed', { design_id: 'other' }),
        toolUse('good', 'add_bed', { design_id: DESIGN_ID }),
      ),
      response(textBlock('done')),
    ]);
    const mcp = new FakeMcpClient();
    const result = await run(claude, mcp);

    expect(mcp.calls).toEqual([{ name: 'add_bed', args: { design_id: DESIGN_ID } }]);
    expect(result.toolCalls.map((c) => c.status)).toEqual(['error', 'ok']);
    const blocks = claude.calls[1].messages.at(-1)!.content as Array<Record<string, unknown>>;
    expect(blocks[0]).toMatchObject({ tool_use_id: 'bad', is_error: true });
    expect(blocks[1]).not.toHaveProperty('is_error');
  });

  it('sends the default allowlist tools to Claude', async () => {
    const defs: McpToolDef[] = [
      'get_design',
      'add_bed',
      'remove_item',
      'create_design',
      'list_designs',
    ].map((name) => ({ name, description: name, inputSchema: { type: 'object' } }));
    const { tools: allowed } = mcpToolsToClaudeTools(defs, DEFAULT_TOOL_ALLOWLIST);
    const claude = new FakeClaudeClient([response(textBlock('hi'))]);
    await run(claude, new FakeMcpClient(), { tools: allowed });

    expect(claude.calls[0].tools.map((t) => t.name)).toEqual(['get_design', 'add_bed', 'remove_item']);
    expect(claude.calls[0].system).toBe('sys');
  });

  it('rejects a requested create_design that is not offered, without calling MCP', async () => {
    const claude = new FakeClaudeClient([
      response(toolUse('c1', 'create_design', { name: 'new' })),
      response(textBlock('cannot')),
    ]);
    const mcp = new FakeMcpClient();
    const result = await run(claude, mcp);

    expect(mcp.calls).toHaveLength(0);
    expect(result.toolCalls).toEqual([
      {
        name: 'create_design',
        arguments: { name: 'new' },
        status: 'error',
        reason: 'Tool create_design is not available',
      },
    ]);
    const last = claude.calls[1].messages.at(-1)!.content as Array<Record<string, unknown>>;
    expect(last[0]).toMatchObject({ tool_use_id: 'c1', is_error: true });
    expect(result.finalText).toBe('cannot');
  });
});
