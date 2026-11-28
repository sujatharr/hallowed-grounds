import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TOOL_ALLOWLIST } from '../src/config.js';
import { log } from '../src/log.js';
import { NOT_FOUND_PREFIX } from '../src/mcp/designNotFound.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import type { McpCallResult, McpClientPort } from '../src/mcp/types.js';
import { handleGetDesign, handleListDesigns } from '../src/routes/designs.js';
import { FakeMcpClient, errorResult } from './helpers/fakes.js';

const ID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';

function makeApp(mcp: McpClientPort): Hono {
  const app = new Hono();
  app.get('/api/designs', (c) => handleListDesigns(c, { mcp }));
  app.get('/api/designs/:id', (c) => handleGetDesign(c, { mcp }));
  return app;
}

const json = (v: unknown): McpCallResult => ({
  content: [{ type: 'text', text: JSON.stringify(v) }],
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/designs', () => {
  it('calls list_designs even though the default allowlist excludes it (Req 3.7)', async () => {
    expect(DEFAULT_TOOL_ALLOWLIST).not.toContain('list_designs');
    const defs = [{ name: 'list_designs', inputSchema: { type: 'object' } }];
    expect(mcpToolsToClaudeTools(defs, DEFAULT_TOOL_ALLOWLIST).tools).toEqual([]);

    const list = [{ id: 'a', name: 'A' }];
    const mcp = new FakeMcpClient(() => json(list));
    const res = await makeApp(mcp).request('/api/designs');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(list);
    expect(mcp.calls).toEqual([{ name: 'list_designs', args: {} }]);
  });

  it('returns an empty list as 200 []', async () => {
    const mcp = new FakeMcpClient(() => json([]));
    const res = await makeApp(mcp).request('/api/designs');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([]);
  });

  it('returns 502 with an error body when the tool errors', async () => {
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const res = await makeApp(new FakeMcpClient(() => errorResult('boom'))).request('/api/designs');
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: expect.any(String) });
  });

  it('returns 503 while MCP is unavailable, without calling the tool', async () => {
    const mcp = new FakeMcpClient();
    const down: McpClientPort = {
      available: false,
      listTools: () => mcp.listTools(),
      callTool: (n, a) => mcp.callTool(n, a),
    };
    const res = await makeApp(down).request('/api/designs');
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(mcp.calls).toEqual([]);
  });
});

describe('GET /api/designs/:id', () => {
  it('returns 200 with the design and passes design_id', async () => {
    const design = { id: ID, beds: [] };
    const mcp = new FakeMcpClient(() => json(design));
    const res = await makeApp(mcp).request(`/api/designs/${ID}`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(design);
    expect(mcp.calls).toEqual([{ name: 'get_design', args: { design_id: ID } }]);
  });

  it.each([
    'not-a-uuid',
    '3F2B8C1E-5A4D-4E6F-8A9B-0C1D2E3F4A5B', // uppercase
    '3f2b8c1e-5a4d-1e6f-8a9b-0c1d2e3f4a5b', // version 1
    '3f2b8c1e-5a4d-4e6f-1a9b-0c1d2e3f4a5b', // bad variant
  ])('returns 400 for invalid id %s without calling MCP', async (bad) => {
    const mcp = new FakeMcpClient(() => json({}));
    const res = await makeApp(mcp).request(`/api/designs/${bad}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(mcp.calls).toEqual([]);
  });

  it('maps NOT_FOUND to 404', async () => {
    const mcp = new FakeMcpClient(() => errorResult(`${NOT_FOUND_PREFIX} nope`));
    const res = await makeApp(mcp).request(`/api/designs/${ID}`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: `Design not found: ${ID}` });
  });

  it('maps other errors and thrown failures to 502', async () => {
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const r1 = await makeApp(new FakeMcpClient(() => errorResult('boom'))).request(`/api/designs/${ID}`);
    expect(r1.status).toBe(502);
    const r2 = await makeApp(
      new FakeMcpClient(() => {
        throw new Error('crash');
      }),
    ).request(`/api/designs/${ID}`);
    expect(r2.status).toBe(502);
  });

  it('returns 503 while MCP is unavailable', async () => {
    const mcp = new FakeMcpClient();
    const down: McpClientPort = {
      available: false,
      listTools: () => mcp.listTools(),
      callTool: (n, a) => mcp.callTool(n, a),
    };
    const res = await makeApp(down).request(`/api/designs/${ID}`);
    expect(res.status).toBe(503);
    expect(mcp.calls).toEqual([]);
  });

  it.each([
    ['a non-UUID', 'x'],
    ['an uppercase UUID', ID.toUpperCase()],
    ['a version 1 id', '3f2b8c1e-5a4d-1e6f-8a9b-0c1d2e3f4a5b'],
    ['a bad-variant id', '3f2b8c1e-5a4d-4e6f-0a9b-0c1d2e3f4a5b'],
  ])('returns 400 without calling MCP for %s', async (_label, bad) => {
    const mcp = new FakeMcpClient(() => json({ id: bad }));
    const res = await makeApp(mcp).request(`/api/designs/${bad}`);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(mcp.calls).toEqual([]);
  });
});
describe('log', () => {
  it('writes to stderr and nothing to stdout', () => {
    const out = vi.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const err = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    log('hello', { a: 1 }, new Error('bad'));
    expect(out).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0]![0])).toContain('hello {"a":1} bad');
  });

  it('survives a throwing stderr write', () => {
    vi.spyOn(process.stderr, 'write').mockImplementation(() => {
      throw new Error('EPIPE');
    });
    expect(() => log('x')).not.toThrow();
  });

  it('route still responds when logging throws', async () => {
    vi.spyOn(process.stderr, 'write').mockImplementation(() => {
      throw new Error('EPIPE');
    });
    const res = await makeApp(new FakeMcpClient(() => errorResult())).request('/api/designs');
    expect(res.status).toBe(502);
  });
});
