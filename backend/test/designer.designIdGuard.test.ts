import { describe, expect, it } from 'vitest';
import { runAgentLoop } from '../src/agent/loop.js';
import type { McpCallResult } from '../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, errorResult, response, textBlock, toolUse } from './helpers/fakes.js';

// Feature: designer, task 16.1. MUST FAIL until task 16.3 is done.
// Same-request create_draft then apply_layout, and the rejections around it.
// **Validates: Requirements 7.27**

const CHAT = 'chat-design';
const NEW_DRAFT = 'draft-new';
const OTHER_DRAFT = 'draft-of-other';
const MY_DRAFT = 'draft-mine';
const FAILED_DRAFT = 'draft-failed';

const tools = ['get_design', 'create_draft', 'apply_layout', 'list_designs'].map((name) => ({
  name,
  description: 'd',
  input_schema: { type: 'object' as const },
}));

const json = (v: unknown): McpCallResult => ({ content: [{ type: 'text', text: JSON.stringify(v) }] });
const rejected = `You can only change the design in this conversation (${CHAT}).`;

const run = (claude: FakeClaudeClient, mcp: FakeMcpClient) =>
  runAgentLoop({
    designId: CHAT,
    systemPrompt: 's',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'design my yard' }] }],
    claude,
    mcp,
    tools,
  });

const designCalls = (mcp: FakeMcpClient) => mcp.calls.filter((c) => c.name !== 'list_designs');
const lastResults = (claude: FakeClaudeClient) =>
  claude.calls[claude.calls.length - 1]!.messages.at(-1)!.content as Array<Record<string, unknown>>;

describe('designer: designId guard in the agent loop', () => {
  it('reads list_designs once per request, at the start', async () => {
    const mcp = new FakeMcpClient((name) => (name === 'list_designs' ? json([]) : json({ ok: true })));
    const claude = new FakeClaudeClient([
      response(toolUse('a', 'get_design', { design_id: CHAT })),
      response(toolUse('b', 'get_design', { design_id: CHAT })),
      response(textBlock('done')),
    ]);
    await run(claude, mcp);
    const listCalls = mcp.calls.filter((c) => c.name === 'list_designs');
    expect(listCalls).toHaveLength(1);
    expect(mcp.calls[0]!.name).toBe('list_designs');
  });

  it('(a) allows apply_layout on the id returned by create_draft in the same request', async () => {
    const mcp = new FakeMcpClient((name) => {
      if (name === 'list_designs') return json([]);
      if (name === 'create_draft') return json({ id: NEW_DRAFT, name: 'Draft', draftOf: CHAT });
      return json({ ok: true });
    });
    const claude = new FakeClaudeClient([
      response(toolUse('c1', 'create_draft', { design_id: CHAT, name: 'Draft' })),
      response(toolUse('c2', 'apply_layout', { design_id: NEW_DRAFT, layout: {} })),
      response(textBlock('done')),
    ]);
    const result = await run(claude, mcp);
    expect(designCalls(mcp).map((c) => c.name)).toEqual(['create_draft', 'apply_layout']);
    expect(designCalls(mcp)[1]!.args).toEqual({ design_id: NEW_DRAFT, layout: {} });
    expect(result.toolCalls.map((c) => c.status)).toEqual(['ok', 'ok']);
  });

  it('allows apply_layout on a Draft of the Chat_Design listed at request start', async () => {
    const mcp = new FakeMcpClient((name) =>
      name === 'list_designs'
        ? json([
            { id: CHAT, name: 'Home' },
            { id: MY_DRAFT, name: 'D', draftOf: CHAT },
          ])
        : json({ ok: true }),
    );
    const claude = new FakeClaudeClient([
      response(toolUse('c', 'apply_layout', { design_id: MY_DRAFT, layout: {} })),
      response(textBlock('done')),
    ]);
    const result = await run(claude, mcp);
    expect(designCalls(mcp)).toEqual([{ name: 'apply_layout', args: { design_id: MY_DRAFT, layout: {} } }]);
    expect(result.toolCalls[0]!.status).toBe('ok');
  });

  it('(b) rejects apply_layout on a Draft of another Design', async () => {
    const mcp = new FakeMcpClient((name) =>
      name === 'list_designs'
        ? json([
            { id: MY_DRAFT, name: 'Mine', draftOf: CHAT },
            { id: OTHER_DRAFT, name: 'Theirs', draftOf: 'other-design' },
          ])
        : json({ ok: true }),
    );
    const claude = new FakeClaudeClient([
      response(toolUse('c', 'apply_layout', { design_id: OTHER_DRAFT, layout: {} })),
      response(textBlock('done')),
    ]);
    const result = await run(claude, mcp);
    expect(designCalls(mcp)).toEqual([]);
    expect(result.toolCalls[0]!.status).toBe('error');
    expect(lastResults(claude)[0]).toMatchObject({ is_error: true, content: rejected });
  });

  it('rejects create_draft aimed at another Design', async () => {
    const mcp = new FakeMcpClient((name) => (name === 'list_designs' ? json([]) : json({ id: 'x' })));
    const claude = new FakeClaudeClient([
      response(toolUse('c', 'create_draft', { design_id: 'some-other-design', name: 'D' })),
      response(textBlock('done')),
    ]);
    const result = await run(claude, mcp);
    expect(designCalls(mcp)).toEqual([]);
    expect(result.toolCalls[0]!.status).toBe('error');
    expect(lastResults(claude)[0]).toMatchObject({ is_error: true, content: rejected });
  });

  it('(c) rejects apply_layout on the id of a create_draft call that returned an error', async () => {
    const mcp = new FakeMcpClient((name) => {
      if (name === 'list_designs') return json([]);
      if (name === 'create_draft') return errorResult(JSON.stringify({ id: FAILED_DRAFT, error: 'boom' }));
      return json({ ok: true });
    });
    const claude = new FakeClaudeClient([
      response(toolUse('c1', 'create_draft', { design_id: CHAT, name: 'Draft' })),
      response(toolUse('c2', 'apply_layout', { design_id: FAILED_DRAFT, layout: {} })),
      response(textBlock('done')),
    ]);
    const result = await run(claude, mcp);
    expect(designCalls(mcp).map((c) => c.name)).toEqual(['create_draft']);
    expect(result.toolCalls.map((c) => c.status)).toEqual(['error', 'error']);
    expect(lastResults(claude)[0]).toMatchObject({ is_error: true, content: rejected });
  });
});
