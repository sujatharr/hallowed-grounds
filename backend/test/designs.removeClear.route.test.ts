import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST, parseToolAllowlist } from '../src/config.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import type { McpCallResult, McpClientPort } from '../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, errorResult } from './helpers/fakes.js';

const ID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';
const ITEM = 'item-1';

const json = (v: unknown): McpCallResult => ({ content: [{ type: 'text', text: JSON.stringify(v) }] });
const coded = (code: string, text = 'failed'): McpCallResult => ({
  isError: true,
  content: [{ type: 'text', text }],
  _meta: { code },
});

function appFor(mcp: McpClientPort) {
  return buildApp({ mcp, claude: new FakeClaudeClient(), tools: [] });
}

function down(mcp: FakeMcpClient): McpClientPort {
  return {
    available: false,
    listTools: () => mcp.listTools(),
    callTool: (n, a) => mcp.callTool(n, a),
  };
}

beforeEach(() => {
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
});
afterEach(() => {
  vi.restoreAllMocks();
});

const routes = [
  {
    label: 'DELETE /api/designs/:id/items/:itemId',
    tool: 'remove_item',
    method: 'DELETE',
    url: (id: string) => `/api/designs/${id}/items/${ITEM}`,
    args: { design_id: ID, item_id: ITEM },
  },
  {
    label: 'POST /api/designs/:id/clear-plants',
    tool: 'clear_plants',
    method: 'POST',
    url: (id: string) => `/api/designs/${id}/clear-plants`,
    args: { design_id: ID },
  },
] as const;

describe.each(routes)('$label', ({ tool, method, url, args }) => {
  const req = (app: ReturnType<typeof appFor>, id = ID) => app.request(url(id), { method });

  it('returns 200 with the Design and calls the tool', async () => {
    const design = { id: ID, items: [] };
    const mcp = new FakeMcpClient(() => json(design));
    const res = await req(appFor(mcp));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(design);
    expect(mcp.calls).toEqual([{ name: tool, args }]);
  });

  it('returns 400 for a malformed design id without calling MCP', async () => {
    const mcp = new FakeMcpClient(() => json({}));
    const res = await req(appFor(mcp), 'not-a-uuid');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(mcp.calls).toEqual([]);
  });

  it('returns 404 when the error code is design_not_found', async () => {
    const mcp = new FakeMcpClient(() => coded('design_not_found'));
    const res = await req(appFor(mcp));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: `Design not found: ${ID}` });
  });

  it('does not return 404 for a "not found" message without a code', async () => {
    const mcp = new FakeMcpClient(() => errorResult('Design not found: nope'));
    const res = await req(appFor(mcp));
    expect(res.status).toBe(502);
  });

  it('returns 503 while MCP is unavailable, without calling the tool', async () => {
    const mcp = new FakeMcpClient();
    const res = await req(appFor(down(mcp)));
    expect(res.status).toBe(503);
    expect(mcp.calls).toEqual([]);
  });

  it('returns 502 for an error result with another code, a thrown failure, or a non-object payload', async () => {
    expect((await req(appFor(new FakeMcpClient(() => coded('other'))))).status).toBe(502);
    expect((await req(appFor(new FakeMcpClient(() => errorResult('boom'))))).status).toBe(502);
    const thrower = new FakeMcpClient(() => {
      throw new Error('crash');
    });
    expect((await req(appFor(thrower))).status).toBe(502);
    expect((await req(appFor(new FakeMcpClient(() => json([1]))))).status).toBe(502);
  });
});

describe('DELETE /api/designs/:id/items/:itemId (item specifics)', () => {
  it('returns 400 for a blank item id without calling MCP', async () => {
    const mcp = new FakeMcpClient(() => json({}));
    const res = await appFor(mcp).request(`/api/designs/${ID}/items/%20%20`, { method: 'DELETE' });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'The item id is not valid' });
    expect(mcp.calls).toEqual([]);
  });

  it('returns 404 when the error code is item_not_found', async () => {
    const mcp = new FakeMcpClient(() => coded('item_not_found'));
    const res = await appFor(mcp).request(`/api/designs/${ID}/items/${ITEM}`, { method: 'DELETE' });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: `Item not found: ${ITEM}` });
  });

  it('returns 404 for design_not_found on the item route', async () => {
    const mcp = new FakeMcpClient(() => coded('design_not_found'));
    const res = await appFor(mcp).request(`/api/designs/${ID}/items/${ITEM}`, { method: 'DELETE' });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: `Design not found: ${ID}` });
  });

  it('does not return 404 for an "Item not found" message without a code', async () => {
    const mcp = new FakeMcpClient(() => errorResult('Item not found: item-1'));
    const res = await appFor(mcp).request(`/api/designs/${ID}/items/${ITEM}`, { method: 'DELETE' });
    expect(res.status).toBe(502);
  });
});

describe('clear_plants allowlist', () => {
  it('is not in the default Tool_Allowlist', () => {
    expect(DEFAULT_TOOL_ALLOWLIST).not.toContain('clear_plants');
    expect(parseToolAllowlist(undefined)).not.toContain('clear_plants');
    expect(parseToolAllowlist('  ,')).not.toContain('clear_plants');
  });

  it('is not among the Groundskeeper tools built from the default allowlist', () => {
    const defs = [...DEFAULT_TOOL_ALLOWLIST, 'clear_plants', 'list_designs'].map((name) => ({
      name,
      description: '',
      inputSchema: { type: 'object' as const },
    }));
    const { tools } = mcpToolsToClaudeTools(defs, DEFAULT_TOOL_ALLOWLIST);
    const names = tools.map((t) => t.name);
    expect(names).not.toContain('clear_plants');
    expect(names).toContain('remove_item');
  });
});
