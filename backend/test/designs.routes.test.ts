import { Hono } from 'hono';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_TOOL_ALLOWLIST } from '../src/config.js';
import { log } from '../src/log.js';
import { NOT_FOUND_PREFIX } from '../src/mcp/designNotFound.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import type { McpCallResult, McpClientPort } from '../src/mcp/types.js';
import { handleGetDesign, handleListDesigns } from '../src/routes/designs.js';
import { FakeMcpClient, errorResult } from './helpers/fakes.js';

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
    const design = { id: 'x', beds: [] };
    const mcp = new FakeMcpClient(() => json(design));
    const res = await makeApp(mcp).request('/api/designs/x');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(design);
    expect(mcp.calls).toEqual([{ name: 'get_design', args: { design_id: 'x' } }]);
  });

  it('maps NOT_FOUND to 404', async () => {
    const mcp = new FakeMcpClient(() => errorResult(`${NOT_FOUND_PREFIX} nope`));
    const res = await makeApp(mcp).request('/api/designs/missing');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Design not found: missing' });
  });

  it('maps other errors and thrown failures to 502', async () => {
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const r1 = await makeApp(new FakeMcpClient(() => errorResult('boom'))).request('/api/designs/x');
    expect(r1.status).toBe(502);
    const r2 = await makeApp(
      new FakeMcpClient(() => {
        throw new Error('crash');
      }),
    ).request('/api/designs/x');
    expect(r2.status).toBe(502);
  });

  it('returns 503 while MCP is unavailable', async () => {
    const mcp = new FakeMcpClient();
    const down: McpClientPort = {
      available: false,
      listTools: () => mcp.listTools(),
      callTool: (n, a) => mcp.callTool(n, a),
    };
    const res = await makeApp(down).request('/api/designs/x');
    expect(res.status).toBe(503);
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
