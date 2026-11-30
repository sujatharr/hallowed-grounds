import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { McpCallResult, McpClientPort } from '../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, errorResult } from './helpers/fakes.js';

// Feature: designer, task 16.1. MUST FAIL until task 16.5 is done.
// **Validates: Requirements 2.13, 2.14, 2.15, 2.16, 5.8**

const ID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';

const json = (v: unknown): McpCallResult => ({ content: [{ type: 'text', text: JSON.stringify(v) }] });
const coded = (code: string, text = 'failed'): McpCallResult => ({
  isError: true,
  content: [{ type: 'text', text }],
  _meta: { code },
});

const appFor = (mcp: McpClientPort) => buildApp({ mcp, claude: new FakeClaudeClient(), tools: [] });
const get = (app: ReturnType<typeof appFor>, path: string) => app.request(path);

const SUN_MAP = {
  season: 'summer',
  cell: 1,
  cells: [{ x: 0.5, y: 0.5, hours: 7.5 }],
  areas: [],
};

beforeEach(() => {
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('GET /api/designs/:id/sun-map', () => {
  it('returns 200 with the Sun_Map and calls get_sun_map with design_id, season and cell', async () => {
    const mcp = new FakeMcpClient(() => json(SUN_MAP));
    const res = await get(appFor(mcp), `/api/designs/${ID}/sun-map?season=summer&cell=1.5`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(SUN_MAP);
    expect(mcp.calls).toEqual([{ name: 'get_sun_map', args: { design_id: ID, season: 'summer', cell: 1.5 } }]);
  });

  it('accepts a call without cell and calls get_sun_map', async () => {
    const mcp = new FakeMcpClient(() => json(SUN_MAP));
    const res = await get(appFor(mcp), `/api/designs/${ID}/sun-map?season=winter`);
    expect(res.status).toBe(200);
    expect(mcp.calls).toHaveLength(1);
    expect(mcp.calls[0]!.name).toBe('get_sun_map');
    expect(mcp.calls[0]!.args).toMatchObject({ design_id: ID, season: 'winter' });
  });

  it.each([
    ['a bad id', '/api/designs/not-a-uuid/sun-map?season=summer', /id/i],
    ['a missing season', `/api/designs/${ID}/sun-map`, /season/i],
    ['a bad season', `/api/designs/${ID}/sun-map?season=autumn`, /season/i],
    ['a non-numeric cell', `/api/designs/${ID}/sun-map?season=summer&cell=abc`, /cell/i],
    ['a cell below 0.5', `/api/designs/${ID}/sun-map?season=summer&cell=0.4`, /cell/i],
    ['a cell above 2', `/api/designs/${ID}/sun-map?season=summer&cell=2.5`, /cell/i],
  ])('returns 400 for %s, naming the field, without calling MCP', async (_label, path, field) => {
    const mcp = new FakeMcpClient(() => json(SUN_MAP));
    const res = await get(appFor(mcp), path);
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toMatch(field);
    expect(mcp.calls).toEqual([]);
  });

  it('maps the design_not_found error code to 404, whatever the message says', async () => {
    const mcp = new FakeMcpClient(() => coded('design_not_found', 'something unrelated'));
    const res = await get(appFor(mcp), `/api/designs/${ID}/sun-map?season=summer`);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: `Design not found: ${ID}` });
    expect(mcp.calls).toEqual([{ name: 'get_sun_map', args: expect.objectContaining({ design_id: ID }) }]);
  });

  it('does not decide the status from message text', async () => {
    const mcp = new FakeMcpClient(() => errorResult('NOT_FOUND: design not found'));
    const res = await get(appFor(mcp), `/api/designs/${ID}/sun-map?season=summer`);
    expect(res.status).toBe(502);
  });

  it('maps other tool errors, thrown failures and timeouts to 502', async () => {
    const other = new FakeMcpClient(() => coded('invalid_input', 'bad'));
    expect((await get(appFor(other), `/api/designs/${ID}/sun-map?season=summer`)).status).toBe(502);

    const thrown = new FakeMcpClient(() => {
      throw new Error('crash');
    });
    expect((await get(appFor(thrown), `/api/designs/${ID}/sun-map?season=summer`)).status).toBe(502);

    vi.useFakeTimers();
    try {
      const hang = new FakeMcpClient(() => new Promise<McpCallResult>(() => {}));
      const pending = get(appFor(hang), `/api/designs/${ID}/sun-map?season=summer`);
      await vi.advanceTimersByTimeAsync(10_000);
      expect((await pending).status).toBe(502);
    } finally {
      vi.useRealTimers();
    }
  });

  it('returns 503 while MCP is unavailable, without calling the tool', async () => {
    const mcp = new FakeMcpClient();
    const down: McpClientPort = {
      available: false,
      listTools: () => mcp.listTools(),
      callTool: (n, a) => mcp.callTool(n, a),
    };
    const res = await get(appFor(down), `/api/designs/${ID}/sun-map?season=summer`);
    expect(res.status).toBe(503);
    expect(mcp.calls).toEqual([]);
  });
});

describe('GET /api/designs with Drafts', () => {
  it('includes draftOf for Drafts only', async () => {
    const list = [
      { id: 'a', name: 'Home' },
      { id: 'b', name: 'Home v2', draftOf: 'a' },
    ];
    const mcp = new FakeMcpClient(() => json(list));
    const res = await get(appFor(mcp), '/api/designs');
    expect(res.status).toBe(200);
    const body = (await res.json()) as Array<Record<string, unknown>>;
    expect(body[0]).not.toHaveProperty('draftOf');
    expect(body[1]!.draftOf).toBe('a');
  });
});
