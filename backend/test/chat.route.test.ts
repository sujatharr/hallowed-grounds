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
  type ClaudeScriptStep,
  type McpCallHandler,
} from './helpers/fakes.js';

const DESIGN = { id: 'd1', name: 'Plot', beds: [] };
const DESIGN_AFTER = { id: 'd1', name: 'Plot', beds: [{ id: 'b1' }] };

const schema = { type: 'object', properties: {} };
const mcpToolDefs: McpToolDef[] = ['create_design', 'list_designs', 'get_design', 'add_bed', 'remove_item'].map(
  (name) => ({ name, description: name, inputSchema: schema }),
);
const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);

const json = (v: unknown) => okResult(JSON.stringify(v));
const body = (designId: unknown = 'd1', content: unknown = 'hello') => ({
  designId,
  messages: [{ role: 'user', content }],
});

function setup(
  script: ClaudeScriptStep[],
  handler: McpCallHandler = () => json(DESIGN),
  opts: { available?: boolean; lookupTimeoutMs?: number } = {},
) {
  const claude = new FakeClaudeClient(script);
  const mcp = new FakeMcpClient(handler, mcpToolDefs);
  if (opts.available !== undefined) Object.defineProperty(mcp, 'available', { value: opts.available });
  const app = buildApp({ mcp, claude, tools, lookupTimeoutMs: opts.lookupTimeoutMs });
  const post = (b: unknown, raw = false) =>
    app.request('/api/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: raw ? (b as string) : JSON.stringify(b),
    });
  return { claude, mcp, post };
}

describe('POST /api/chat', () => {
  it('returns exactly reply, toolCalls and design on success (6.1, 5.1)', async () => {
    let added = false;
    const { post } = setup(
      [
        response(toolUse('t1', 'add_bed', { design_id: 'd1', x: 1 })),
        response(textBlock('Done.')),
      ],
      (name) => {
        if (name === 'add_bed') {
          added = true;
          return okResult('added');
        }
        return json(added ? DESIGN_AFTER : DESIGN);
      },
    );
    const res = await post(body());
    expect(res.status).toBe(200);
    const out = (await res.json()) as Record<string, unknown>;
    expect(Object.keys(out).sort()).toEqual(['design', 'reply', 'toolCalls']);
    expect(out.reply).toBe('Done.');
    expect(out.toolCalls).toEqual([{ name: 'add_bed', arguments: { design_id: 'd1', x: 1 }, status: 'ok' }]);
    expect(out.design).toEqual(DESIGN_AFTER);
  });

  it('returns empty toolCalls when Claude calls no tools', async () => {
    const { post } = setup([response(textBlock('Hi'))]);
    const out = (await (await post(body())).json()) as Record<string, unknown>;
    expect(out).toEqual({ reply: 'Hi', toolCalls: [], design: DESIGN });
  });

  describe('400 mappings', () => {
    it.each([
      ['empty designId', body('')],
      ['missing designId', { messages: [{ role: 'user', content: 'x' }] }],
      ['empty messages', { designId: 'd1', messages: [] }],
      ['empty content', body('d1', '')],
      ['bad role', { designId: 'd1', messages: [{ role: 'system', content: 'x' }] }],
      ['trailing assistant', { designId: 'd1', messages: [{ role: 'assistant', content: 'x' }] }],
    ])('rejects %s', async (_label, payload) => {
      const { post, claude, mcp } = setup([]);
      const res = await post(payload);
      expect(res.status).toBe(400);
      const out = (await res.json()) as { error: string };
      expect(typeof out.error).toBe('string');
      expect(out.error.length).toBeGreaterThan(0);
      expect(claude.calls).toHaveLength(0);
      expect(mcp.calls).toHaveLength(0);
    });

    it('rejects a non-JSON body', async () => {
      const { post } = setup([]);
      const res = await post('{not json', true);
      expect(res.status).toBe(400);
      expect(((await res.json()) as { error: string }).error).toMatch(/JSON/);
    });
  });

  it('maps Design_Not_Found to 404 naming the designId (6.4)', async () => {
    const { post, claude } = setup([], () => errorResult('NOT_FOUND: no such design'));
    const res = await post(body('ghost'));
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: string }).error).toContain('ghost');
    expect(claude.calls).toHaveLength(0);
  });

  it('maps an initial lookup failure to 502', async () => {
    const { post, claude } = setup([], () => errorResult('boom'));
    const res = await post(body());
    expect(res.status).toBe(502);
    expect(claude.calls).toHaveLength(0);
  });

  it('maps an initial lookup that throws to 502', async () => {
    const { post } = setup([], () => {
      throw new Error('transport closed');
    });
    expect((await post(body())).status).toBe(502);
  });

  it('maps an initial lookup timeout to 502', async () => {
    const { post } = setup([], () => new Promise(() => {}), { lookupTimeoutMs: 20 });
    expect((await post(body())).status).toBe(502);
  });

  it('maps a Claude failure to 502 without leaking the message', async () => {
    const { post } = setup([new Error('sk-secret-key exploded')]);
    const res = await post(body());
    expect(res.status).toBe(502);
    expect(JSON.stringify(await res.json())).not.toContain('sk-secret-key');
  });

  it('returns 503 when MCP is unavailable', async () => {
    const { post, claude, mcp } = setup([], undefined, { available: false });
    const res = await post(body());
    expect(res.status).toBe(503);
    expect(claude.calls).toHaveLength(0);
    expect(mcp.calls).toHaveLength(0);
  });

  it('gives 400 before 503 for an invalid request when MCP is unavailable', async () => {
    const { post } = setup([], undefined, { available: false });
    expect((await post(body(''))).status).toBe(400);
  });

  it('returns design: null with 200 when the final get_design fails', async () => {
    let gets = 0;
    const { post } = setup([response(textBlock('ok'))], (name) => {
      if (name === 'get_design' && ++gets > 1) return errorResult('late failure');
      return json(DESIGN);
    });
    const res = await post(body());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ reply: 'ok', toolCalls: [], design: null });
  });

  it('returns design: null with 200 when the final get_design throws', async () => {
    let gets = 0;
    const { post } = setup([response(textBlock('ok'))], (name) => {
      if (name === 'get_design' && ++gets > 1) throw new Error('gone');
      return json(DESIGN);
    });
    const res = await post(body());
    expect(res.status).toBe(200);
    expect(((await res.json()) as { design: unknown }).design).toBeNull();
  });

  it('still returns 200 when a tool result has isError, recording status error (6.6)', async () => {
    const { post, claude } = setup(
      [response(toolUse('t1', 'add_bed', { design_id: 'd1' })), response(textBlock('That failed.'))],
      (name) => (name === 'add_bed' ? errorResult('bad bed') : json(DESIGN)),
    );
    const res = await post(body());
    expect(res.status).toBe(200);
    const out = (await res.json()) as { reply: string; toolCalls: Array<{ status: string }> };
    expect(out.reply).toBe('That failed.');
    expect(out.toolCalls.map((t) => t.status)).toEqual(['error']);
    // The error was reported back to Claude as an is_error tool_result.
    const last = claude.calls[1]!.messages.at(-1)!;
    expect(JSON.stringify(last.content)).toContain('"is_error":true');
  });

  it('sends only allowlisted tools to Claude, excluding create_design and list_designs', async () => {
    const { post, claude } = setup([response(textBlock('hi'))]);
    await post(body());
    const names = claude.calls[0]!.tools.map((t) => t.name).sort();
    expect(names).toEqual(['add_bed', 'get_design', 'remove_item']);
    expect(names).not.toContain('create_design');
    expect(names).not.toContain('list_designs');
  });

  it('produces identical Claude input for identical requests', async () => {
    const run = async () => {
      const { post, claude } = setup([response(textBlock('hi'))]);
      await post(body());
      return claude.calls[0];
    };
    expect(await run()).toEqual(await run());
  });
});
