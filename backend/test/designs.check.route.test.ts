import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { NOT_FOUND_PREFIX } from '../src/mcp/designNotFound.js';
import type { McpCallResult, McpClientPort } from '../src/mcp/types.js';
import { handleCheckDesign } from '../src/routes/designs.js';
import { FakeMcpClient, errorResult } from './helpers/fakes.js';

const ID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';

function makeApp(mcp: McpClientPort): Hono {
  const app = new Hono();
  app.get('/api/designs/:id/check', (c) => handleCheckDesign(c, { mcp }));
  return app;
}

const json = (v: unknown): McpCallResult => ({
  content: [{ type: 'text', text: JSON.stringify(v) }],
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/designs/:id/check', () => {
  it('returns 200 with the Check_Result and calls check_design with design_id', async () => {
    const checkResult = {
      beds: [{ bedId: 'b1', summerHours: 6, winterHours: 4 }],
      warnings: [],
      unknownPlantIds: [],
      plants: {},
      location: { name: 'Brisbane', fallback: false },
    };
    const mcp = new FakeMcpClient(() => json(checkResult));
    const res = await makeApp(mcp).request(`/api/designs/${ID}/check`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(checkResult);
    expect(mcp.calls).toEqual([{ name: 'check_design', args: { design_id: ID } }]);
  });

  it('prefers structuredContent over text content', async () => {
    const payload = { beds: [], warnings: [] };
    const mcp = new FakeMcpClient(() => ({ content: [], structuredContent: payload }));
    const res = await makeApp(mcp).request(`/api/designs/${ID}/check`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(payload);
  });

  it('maps NOT_FOUND to 404', async () => {
    const mcp = new FakeMcpClient(() => errorResult(`${NOT_FOUND_PREFIX} nope`));
    const res = await makeApp(mcp).request(`/api/designs/${ID}/check`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: `Design not found: ${ID}` });
  });

  it.each([
    'not-a-uuid',
    ID.toUpperCase(),
    '3f2b8c1e-5a4d-1e6f-8a9b-0c1d2e3f4a5b', // version 1
    '3f2b8c1e-5a4d-4e6f-1a9b-0c1d2e3f4a5b', // bad variant
  ])('returns 400 for invalid id %s without calling MCP', async (bad) => {
    const mcp = new FakeMcpClient(() => json({}));
    const res = await makeApp(mcp).request(`/api/designs/${bad}/check`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(mcp.calls).toEqual([]);
  });

  it('maps other errors and thrown failures to 502', async () => {
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const r1 = await makeApp(new FakeMcpClient(() => errorResult('boom'))).request(`/api/designs/${ID}/check`);
    expect(r1.status).toBe(502);
    expect(await r1.json()).toEqual({ error: expect.any(String) });
    const r2 = await makeApp(
      new FakeMcpClient(() => {
        throw new Error('crash');
      }),
    ).request(`/api/designs/${ID}/check`);
    expect(r2.status).toBe(502);
  });

  it('returns 503 while MCP is unavailable, without calling the tool', async () => {
    const mcp = new FakeMcpClient();
    const down: McpClientPort = {
      available: false,
      listTools: () => mcp.listTools(),
      callTool: (n, a) => mcp.callTool(n, a),
    };
    const res = await makeApp(down).request(`/api/designs/${ID}/check`);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(mcp.calls).toEqual([]);
  });
});
