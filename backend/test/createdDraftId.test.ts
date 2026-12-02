import { describe, expect, it } from 'vitest';
import { runAgentLoop } from '../src/agent/loop.js';
import { buildApp } from '../src/app.js';
import type { McpCallResult, McpToolDef } from '../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, errorResult, response, textBlock, toolUse } from './helpers/fakes.js';

// Feature: designer, task 18.4 follow-up. createdDraftId on the loop result and the chat response.
// **Validates: Requirements 7.28**

const CHAT = 'chat-design';
const schema = { type: 'object' as const };
const tools = ['get_design', 'create_draft', 'apply_layout', 'list_designs'].map((name) => ({
  name,
  description: 'd',
  input_schema: schema,
}));
const mcpToolDefs: McpToolDef[] = tools.map((t) => ({ name: t.name, description: 'd', inputSchema: schema }));

const json = (v: unknown): McpCallResult => ({ content: [{ type: 'text', text: JSON.stringify(v) }] });
const DESIGN = { id: CHAT, name: 'Plot', beds: [] };

type Step = 'ok1' | 'ok2' | 'fail';

function scenario(steps: Step[]) {
  const script = [
    ...steps.map((s, i) => response(toolUse(`c${i}`, 'create_draft', { design_id: CHAT, name: `D${i}`, s }))),
    response(textBlock('done')),
  ];
  const ids = { ok1: 'draft-1', ok2: 'draft-2', fail: 'draft-failed' };
  const handler = (name: string, args: Record<string, unknown>): McpCallResult => {
    if (name === 'create_draft') {
      const step = args.s as Step;
      return step === 'fail'
        ? errorResult(JSON.stringify({ id: ids.fail, error: 'boom' }))
        : json({ id: ids[step], name: args.name, draftOf: CHAT });
    }
    if (name === 'list_designs') return json([]);
    return json(DESIGN);
  };
  return { script, handler };
}

// One create_draft per model round, so the script has one step per create.
const loop = (steps: Step[]) => {
  const { script, handler } = scenario(steps);
  const mcp = new FakeMcpClient(handler);
  return runAgentLoop({
    designId: CHAT,
    systemPrompt: 's',
    messages: [{ role: 'user', content: [{ type: 'text', text: 'go' }] }],
    claude: new FakeClaudeClient(script),
    mcp,
    tools,
  });
};

const post = async (steps: Step[]) => {
  const { script, handler } = scenario(steps);
  const app = buildApp({ mcp: new FakeMcpClient(handler, mcpToolDefs), claude: new FakeClaudeClient(script), tools });
  const res = await app.request('/api/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ designId: CHAT, messages: [{ role: 'user', content: 'go' }] }),
  });
  return { res, out: (await res.json()) as Record<string, unknown> };
};

describe('createdDraftId in the agent loop', () => {
  it('is the id of a successful create_draft', async () => {
    expect((await loop(['ok1'])).createdDraftId).toBe('draft-1');
  });
  it('is absent when create_draft failed', async () => {
    expect('createdDraftId' in (await loop(['fail']))).toBe(false);
  });
  it('is absent when no create_draft was called', async () => {
    const claude = new FakeClaudeClient([response(textBlock('hi'))]);
    const result = await runAgentLoop({
      designId: CHAT,
      systemPrompt: 's',
      messages: [{ role: 'user', content: [{ type: 'text', text: 'go' }] }],
      claude,
      mcp: new FakeMcpClient(() => json({})),
      tools,
    });
    expect('createdDraftId' in result).toBe(false);
  });
  it('is the last successful id when two creates succeed', async () => {
    expect((await loop(['ok1', 'ok2'])).createdDraftId).toBe('draft-2');
  });
  it('ignores a later failed create and keeps the last successful id', async () => {
    expect((await loop(['ok1', 'fail'])).createdDraftId).toBe('draft-1');
  });
});

describe('createdDraftId in POST /api/chat', () => {
  it('returns createdDraftId after a successful create_draft', async () => {
    const { res, out } = await post(['ok1']);
    expect(res.status).toBe(200);
    expect(out.createdDraftId).toBe('draft-1');
    expect(Object.keys(out).sort()).toEqual(['createdDraftId', 'design', 'reply', 'toolCalls']);
  });
  it('omits createdDraftId when create_draft failed', async () => {
    const { out } = await post(['fail']);
    expect(Object.keys(out).sort()).toEqual(['design', 'reply', 'toolCalls']);
  });
  it('omits createdDraftId when there was no create_draft', async () => {
    const { out } = await post([]);
    expect(Object.keys(out).sort()).toEqual(['design', 'reply', 'toolCalls']);
  });
  it('returns the last id when two creates succeed', async () => {
    const { out } = await post(['ok1', 'ok2']);
    expect(out.createdDraftId).toBe('draft-2');
  });
});
