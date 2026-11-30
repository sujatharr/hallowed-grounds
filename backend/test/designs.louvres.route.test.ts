import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { McpCallResult, McpClientPort } from '../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, errorResult } from './helpers/fakes.js';

const ID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';
const SID = 'struct-1';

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

const put = (app: ReturnType<typeof appFor>, body: unknown = { state: 'closed' }, id = ID, sid = SID) =>
  app.request(`/api/designs/${id}/structures/${sid}/louvres`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

beforeEach(() => {
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
});
afterEach(() => {
  vi.restoreAllMocks();
});

// **Validates: Requirements 14.1 to 14.8, 21.1**
describe('PUT /api/designs/:id/structures/:sid/louvres', () => {
  it('returns 200 with the Design and calls set_louvres', async () => {
    const design = { id: ID, structures: [] };
    const mcp = new FakeMcpClient(() => json(design));
    const res = await put(appFor(mcp), { state: 'open' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(design);
    expect(mcp.calls).toEqual([
      { name: 'set_louvres', args: { design_id: ID, structure_id: SID, state: 'open' } },
    ]);
  });

  it('returns 400 for a malformed design id without calling MCP', async () => {
    const mcp = new FakeMcpClient(() => json({}));
    const res = await put(appFor(mcp), { state: 'open' }, 'not-a-uuid');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(mcp.calls).toEqual([]);
  });

  it('returns 400 for a body that is not valid JSON without calling MCP', async () => {
    const mcp = new FakeMcpClient(() => json({}));
    const res = await put(appFor(mcp), '{not json');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(mcp.calls).toEqual([]);
  });

  it.each([{ state: 'ajar' }, { state: 1 }, {}, [], null, 'closed'])(
    'returns 400 naming the state field for body %j without calling MCP',
    async (body) => {
      const mcp = new FakeMcpClient(() => json({}));
      const res = await put(appFor(mcp), body);
      expect(res.status).toBe(400);
      expect(mcp.calls).toEqual([]);
    },
  );

  it('names the state field when the state value is invalid', async () => {
    const res = await put(appFor(new FakeMcpClient(() => json({}))), { state: 'ajar' });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain('state');
  });

  it('returns 404 for design_not_found', async () => {
    const res = await put(appFor(new FakeMcpClient(() => coded('design_not_found'))));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: `Design not found: ${ID}` });
  });

  it('returns 404 for item_not_found', async () => {
    const res = await put(appFor(new FakeMcpClient(() => coded('item_not_found'))));
    expect(res.status).toBe(404);
  });

  it('returns 409 with the Server message for not_a_louvred_roof, taking the status from the code', async () => {
    const msg = 'Only a cover with adjustable slats can be opened or closed.';
    expect(msg.toLowerCase()).not.toContain('louvred roof');
    const res = await put(appFor(new FakeMcpClient(() => coded('not_a_louvred_roof', msg))));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: msg });
  });

  it('does not return 404 or 409 for matching message text without a code', async () => {
    expect((await put(appFor(new FakeMcpClient(() => errorResult('Item not found: struct-1'))))).status).toBe(502);
    expect(
      (await put(appFor(new FakeMcpClient(() => errorResult('That is not a louvred roof'))))).status,
    ).toBe(502);
  });

  it('returns 503 while MCP is unavailable, without calling the tool', async () => {
    const mcp = new FakeMcpClient();
    const res = await put(appFor(down(mcp)));
    expect(res.status).toBe(503);
    expect(mcp.calls).toEqual([]);
  });

  it('returns 502 for another code, a thrown failure, or a non-object payload', async () => {
    expect((await put(appFor(new FakeMcpClient(() => coded('other'))))).status).toBe(502);
    expect((await put(appFor(new FakeMcpClient(() => errorResult('boom'))))).status).toBe(502);
    const thrower = new FakeMcpClient(() => {
      throw new Error('crash');
    });
    expect((await put(appFor(thrower))).status).toBe(502);
    expect((await put(appFor(new FakeMcpClient(() => json([1]))))).status).toBe(502);
  });
});

// **Validates: Requirements 14.9, 14.8, 21.1**
describe('DELETE /api/designs/:id/items/:itemId for a kept item', () => {
  const del = (app: ReturnType<typeof appFor>) =>
    app.request(`/api/designs/${ID}/items/item-1`, { method: 'DELETE' });

  it('returns 409 with the Server message for item_kept', async () => {
    const msg = 'Rose Bed is marked keep. Clear the keep mark first.';
    const res = await del(appFor(new FakeMcpClient(() => coded('item_kept', msg))));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: msg });
  });

  it('does not return 409 for a "keep" message without a code', async () => {
    const res = await del(appFor(new FakeMcpClient(() => errorResult('Rose Bed is marked keep'))));
    expect(res.status).toBe(502);
  });
});
