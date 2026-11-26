import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import type { McpCallResult, McpClientPort } from '../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, errorResult } from './helpers/fakes.js';

const json = (v: unknown): McpCallResult => ({ content: [{ type: 'text', text: JSON.stringify(v) }] });
const DESIGN = { id: 'd1', name: 'Yard', beds: [] };
const VALID = { name: 'Yard', postcode: '2000', lotWidth: 10, lotDepth: 20 };

function setup(mcp: McpClientPort = new FakeMcpClient(() => json(DESIGN))) {
  const claude = new FakeClaudeClient();
  // An empty tool list means create_design is not in any allowlist.
  const app = buildApp({ mcp, claude, tools: [] });
  const post = (body: unknown, raw = false) =>
    app.request('/api/designs', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: raw ? (body as string) : JSON.stringify(body),
    });
  return { app, claude, post };
}

function unavailable(inner: FakeMcpClient): McpClientPort {
  return { available: false, listTools: () => inner.listTools(), callTool: (n, a) => inner.callTool(n, a) };
}

beforeEach(() => {
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('POST /api/designs', () => {
  it('calls create_design once with the exact arguments and returns 201 with the design', async () => {
    const mcp = new FakeMcpClient(() => json(DESIGN));
    const { post, claude } = setup(mcp);
    const res = await post({ ...VALID, northAngle: 90 });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(DESIGN);
    expect(mcp.calls).toEqual([
      {
        name: 'create_design',
        args: {
          name: 'Yard',
          postcode: '2000',
          lot_boundary: [
            [0, 0],
            [10, 0],
            [10, 20],
            [0, 20],
          ],
          northAngle: 90,
        },
      },
    ]);
    expect(claude.calls).toEqual([]);
  });

  it('defaults northAngle to 0 when absent', async () => {
    const mcp = new FakeMcpClient(() => json(DESIGN));
    const res = await setup(mcp).post(VALID);
    expect(res.status).toBe(201);
    expect(mcp.calls[0]?.args.northAngle).toBe(0);
  });

  it('accepts northAngle 0 and 359', async () => {
    for (const n of [0, 359]) {
      const mcp = new FakeMcpClient(() => json(DESIGN));
      const res = await setup(mcp).post({ ...VALID, northAngle: n });
      expect(res.status).toBe(201);
      expect(mcp.calls[0]?.args.northAngle).toBe(n);
    }
  });

  it('reads the design from structuredContent when present', async () => {
    const mcp = new FakeMcpClient(() => ({ content: [], structuredContent: DESIGN }));
    const res = await setup(mcp).post(VALID);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual(DESIGN);
  });

  it('does not depend on the tool allowlist', async () => {
    const mcp = new FakeMcpClient(() => json(DESIGN));
    const { post } = setup(mcp);
    expect((await post(VALID)).status).toBe(201);
    expect(mcp.calls).toHaveLength(1);
  });

  describe('400 validation failures name the field', () => {
    const cases: Array<[string, unknown, string]> = [
      ['missing name', { ...VALID, name: undefined }, 'name'],
      ['blank name', { ...VALID, name: '   ' }, 'name'],
      ['non-string name', { ...VALID, name: 5 }, 'name'],
      ['missing postcode', { ...VALID, postcode: undefined }, 'postcode'],
      ['3-digit postcode', { ...VALID, postcode: '200' }, 'postcode'],
      ['5-digit postcode', { ...VALID, postcode: '20000' }, 'postcode'],
      ['non-digit postcode', { ...VALID, postcode: '20a0' }, 'postcode'],
      ['numeric postcode', { ...VALID, postcode: 2000 }, 'postcode'],
      ['string lotWidth', { ...VALID, lotWidth: '10' }, 'lotWidth'],
      ['zero lotWidth', { ...VALID, lotWidth: 0 }, 'lotWidth'],
      ['negative lotWidth', { ...VALID, lotWidth: -3 }, 'lotWidth'],
      ['null lotWidth (NaN serialises to null)', { ...VALID, lotWidth: null }, 'lotWidth'],
      ['missing lotWidth', { ...VALID, lotWidth: undefined }, 'lotWidth'],
      ['string lotDepth', { ...VALID, lotDepth: '20' }, 'lotDepth'],
      ['zero lotDepth', { ...VALID, lotDepth: 0 }, 'lotDepth'],
      ['negative lotDepth', { ...VALID, lotDepth: -1 }, 'lotDepth'],
      ['null lotDepth (NaN serialises to null)', { ...VALID, lotDepth: null }, 'lotDepth'],
      ['northAngle 360', { ...VALID, northAngle: 360 }, 'northAngle'],
      ['northAngle -1', { ...VALID, northAngle: -1 }, 'northAngle'],
      ['string northAngle', { ...VALID, northAngle: '90' }, 'northAngle'],
    ];
    it.each(cases)('%s', async (_label, body, field) => {
      const mcp = new FakeMcpClient(() => json(DESIGN));
      const { post, claude } = setup(mcp);
      const res = await post(body);
      expect(res.status).toBe(400);
      const out = (await res.json()) as { error: string };
      expect(out.error).toContain(field);
      expect(mcp.calls).toEqual([]);
      expect(claude.calls).toEqual([]);
    });

    it('rejects a non-JSON body', async () => {
      const mcp = new FakeMcpClient(() => json(DESIGN));
      const res = await setup(mcp).post('not json{', true);
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: expect.any(String) });
      expect(mcp.calls).toEqual([]);
    });

    it('rejects a non-object JSON body', async () => {
      const res = await setup().post([1, 2]);
      expect(res.status).toBe(400);
    });
  });

  it('returns 400 rather than 503 when the body is invalid and MCP is unavailable', async () => {
    const inner = new FakeMcpClient(() => json(DESIGN));
    const { post } = setup(unavailable(inner));
    expect((await post({ ...VALID, lotWidth: 0 })).status).toBe(400);
    expect((await post('nope', true)).status).toBe(400);
    expect(inner.calls).toEqual([]);
  });

  it('returns 503 when MCP is unavailable and the body is valid, without calling the tool', async () => {
    const inner = new FakeMcpClient(() => json(DESIGN));
    const { post, claude } = setup(unavailable(inner));
    const res = await post(VALID);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(inner.calls).toEqual([]);
    expect(claude.calls).toEqual([]);
  });

  it('returns 502 when the tool call throws', async () => {
    const mcp = new FakeMcpClient(() => {
      throw new Error('transport closed');
    });
    const { post, claude } = setup(mcp);
    const res = await post(VALID);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(claude.calls).toEqual([]);
  });

  it('returns 502 when the tool result is an error', async () => {
    const res = await setup(new FakeMcpClient(() => errorResult('boom'))).post(VALID);
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ error: expect.any(String) });
  });

  it('returns 502 when the tool payload is not a design object', async () => {
    const res = await setup(new FakeMcpClient(() => json([1, 2]))).post(VALID);
    expect(res.status).toBe(502);
  });
});
