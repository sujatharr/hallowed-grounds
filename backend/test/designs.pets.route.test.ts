import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NOT_FOUND_PREFIX } from '../src/mcp/designNotFound.js';
import type { McpCallResult, McpClientPort } from '../src/mcp/types.js';
import { handleSetPets } from '../src/routes/designs.js';
import { FakeMcpClient, errorResult } from './helpers/fakes.js';

const ID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';

function makeApp(mcp: McpClientPort): Hono {
  const app = new Hono();
  app.put('/api/designs/:id/pets', (c) => handleSetPets(c, { mcp }));
  return app;
}

const json = (v: unknown): McpCallResult => ({
  content: [{ type: 'text', text: JSON.stringify(v) }],
});

function put(app: Hono, id: string, body: unknown, raw = false) {
  return app.request(`/api/designs/${id}/pets`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: raw ? (body as string) : JSON.stringify(body),
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('PUT /api/designs/:id/pets', () => {
  it.each([true, false])('returns 200 with the Design and calls set_pets for hasPets=%s', async (hasPets) => {
    const design = { id: ID, hasPets };
    const mcp = new FakeMcpClient(() => json(design));
    const res = await put(makeApp(mcp), ID, { hasPets });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(design);
    expect(mcp.calls).toEqual([{ name: 'set_pets', args: { design_id: ID, has_pets: hasPets } }]);
  });

  it('returns 400 for a malformed id without calling MCP', async () => {
    const mcp = new FakeMcpClient(() => json({}));
    const res = await put(makeApp(mcp), 'not-a-uuid', { hasPets: true });
    expect(res.status).toBe(400);
    expect(mcp.calls).toEqual([]);
  });

  it.each([
    ['missing hasPets', {}],
    ['string hasPets', { hasPets: 'true' }],
    ['number hasPets', { hasPets: 1 }],
    ['null hasPets', { hasPets: null }],
    ['array body', [true]],
    ['string body', 'x'],
  ])('returns 400 for %s without calling MCP', async (_n, body) => {
    const mcp = new FakeMcpClient(() => json({}));
    const res = await put(makeApp(mcp), ID, body);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(mcp.calls).toEqual([]);
  });

  it('returns 400 for invalid JSON without calling MCP', async () => {
    const mcp = new FakeMcpClient(() => json({}));
    const res = await put(makeApp(mcp), ID, '{nope', true);
    expect(res.status).toBe(400);
    expect(mcp.calls).toEqual([]);
  });

  it('maps NOT_FOUND to 404', async () => {
    const mcp = new FakeMcpClient(() => errorResult(`${NOT_FOUND_PREFIX} nope`));
    const res = await put(makeApp(mcp), ID, { hasPets: true });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: `Design not found: ${ID}` });
  });

  it('maps other errors and thrown failures to 502', async () => {
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const r1 = await put(makeApp(new FakeMcpClient(() => errorResult('boom'))), ID, { hasPets: true });
    expect(r1.status).toBe(502);
    const r2 = await put(
      makeApp(
        new FakeMcpClient(() => {
          throw new Error('crash');
        }),
      ),
      ID,
      { hasPets: true },
    );
    expect(r2.status).toBe(502);
  });

  it('returns 503 while MCP is unavailable, without calling the tool', async () => {
    const mcp = new FakeMcpClient();
    const down: McpClientPort = {
      available: false,
      listTools: () => mcp.listTools(),
      callTool: (n, a) => mcp.callTool(n, a),
    };
    const res = await put(makeApp(down), ID, { hasPets: true });
    expect(res.status).toBe(503);
    expect(mcp.calls).toEqual([]);
  });
});
