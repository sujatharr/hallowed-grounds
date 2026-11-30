import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../src/config.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import type { McpToolDef } from '../src/mcp/types.js';
import {
  errorResult,
  FakeClaudeClient,
  FakeMcpClient,
  okResult,
  response,
  textBlock,
  toolUse,
  type McpCallHandler,
} from './helpers/fakes.js';

// Feature: designer, task 16.3. The chat route passes Drafts that existed at request start to the loop.
// **Validates: Requirements 7.27**

const CHAT = 'chat-design';
const MY_DRAFT = 'draft-mine';
const OTHER_DRAFT = 'draft-other';
const DESIGN = { id: CHAT, name: 'Plot', beds: [] };

const mcpToolDefs: McpToolDef[] = ['get_design', 'list_designs', 'apply_layout'].map((name) => ({
  name,
  description: name,
  inputSchema: { type: 'object', properties: {} },
}));
const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);
const json = (v: unknown) => okResult(JSON.stringify(v));

async function chat(target: string, list: McpCallHandler) {
  const mcp = new FakeMcpClient((name, args) => {
    if (name === 'list_designs') return list(name, args);
    return json(name === 'get_design' ? DESIGN : { ok: true });
  }, mcpToolDefs);
  const claude = new FakeClaudeClient([
    response(toolUse('t1', 'apply_layout', { design_id: target, layout: {} })),
    response(textBlock('done')),
  ]);
  const app = buildApp({ mcp, claude, tools });
  const res = await app.request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ designId: CHAT, messages: [{ role: 'user', content: 'hi' }] }),
  });
  const out = (await res.json()) as { toolCalls: Array<{ status: string }> };
  return { mcp, out };
}

const summaries = () =>
  json([
    { id: CHAT, name: 'Home' },
    { id: MY_DRAFT, name: 'D', draftOf: CHAT },
    { id: OTHER_DRAFT, name: 'E', draftOf: 'another-design' },
  ]);

describe('designer: chat route and Drafts at request start', () => {
  it('lists designs once and allows a Draft of the chat design', async () => {
    const { mcp, out } = await chat(MY_DRAFT, summaries);
    expect(mcp.calls.filter((c) => c.name === 'list_designs')).toHaveLength(1);
    expect(mcp.calls.some((c) => c.name === 'apply_layout')).toBe(true);
    expect(out.toolCalls.map((c) => c.status)).toEqual(['ok']);
  });

  it('rejects a Draft of another design', async () => {
    const { mcp, out } = await chat(OTHER_DRAFT, summaries);
    expect(mcp.calls.some((c) => c.name === 'apply_layout')).toBe(false);
    expect(out.toolCalls.map((c) => c.status)).toEqual(['error']);
  });

  it('treats a failed list_designs call as no Drafts without failing the request', async () => {
    const { mcp, out } = await chat(MY_DRAFT, () => errorResult('boom'));
    expect(mcp.calls.some((c) => c.name === 'apply_layout')).toBe(false);
    expect(out.toolCalls.map((c) => c.status)).toEqual(['error']);
  });
});
