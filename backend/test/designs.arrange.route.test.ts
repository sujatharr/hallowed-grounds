import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../src/config.js';
import { mcpToolsToClaudeTools } from '../src/mcp/toolConversion.js';
import type { McpCallResult, McpClientPort } from '../src/mcp/types.js';
import { buildSystemPrompt } from '../src/claude/systemPrompt.js';
import { FakeClaudeClient, FakeMcpClient, errorResult } from './helpers/fakes.js';

const ID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';
const BED = 'bed-1';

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

const post = (app: ReturnType<typeof appFor>, id = ID, bed = BED) =>
  app.request(`/api/designs/${id}/beds/${bed}/arrange`, { method: 'POST' });

beforeEach(() => {
  vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
});
afterEach(() => {
  vi.restoreAllMocks();
});

// **Validates: Requirements 10.6, 10.7, 10.8, 10.9, 10.10, 10.11**
describe('POST /api/designs/:id/beds/:bedId/arrange', () => {
  it('returns 200 with the Design and calls arrange_bed', async () => {
    const design = { id: ID, items: [] };
    const mcp = new FakeMcpClient(() => json(design));
    const res = await post(appFor(mcp));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(design);
    expect(mcp.calls).toEqual([{ name: 'arrange_bed', args: { design_id: ID, bed_id: BED } }]);
  });

  it('returns 400 for a malformed design id without calling MCP', async () => {
    const mcp = new FakeMcpClient(() => json({}));
    const res = await post(appFor(mcp), 'not-a-uuid');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: expect.any(String) });
    expect(mcp.calls).toEqual([]);
  });

  it('returns 400 for a blank bed id without calling MCP', async () => {
    const mcp = new FakeMcpClient(() => json({}));
    const res = await post(appFor(mcp), ID, '%20%20');
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'The bed id is not valid' });
    expect(mcp.calls).toEqual([]);
  });

  it('returns 404 for design_not_found', async () => {
    const res = await post(appFor(new FakeMcpClient(() => coded('design_not_found'))));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: `Design not found: ${ID}` });
  });

  it('returns 404 for bed_not_found', async () => {
    const res = await post(appFor(new FakeMcpClient(() => coded('bed_not_found'))));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: `Bed not found: ${BED}` });
  });

  it('returns 409 with the tool message for does_not_fit', async () => {
    const msg = 'The plants in Bed 1 do not fit in rows. Nothing was moved.';
    const res = await post(appFor(new FakeMcpClient(() => coded('does_not_fit', msg))));
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: msg });
  });

  it('does not return 404 or 409 for matching messages without a code', async () => {
    expect((await post(appFor(new FakeMcpClient(() => errorResult('Bed not found: bed-1'))))).status).toBe(502);
    expect((await post(appFor(new FakeMcpClient(() => errorResult('does_not_fit'))))).status).toBe(502);
  });

  it('returns 503 while MCP is unavailable, without calling the tool', async () => {
    const mcp = new FakeMcpClient();
    const res = await post(appFor(down(mcp)));
    expect(res.status).toBe(503);
    expect(mcp.calls).toEqual([]);
  });

  it('returns 502 for another code, a thrown failure, or a non-object payload', async () => {
    expect((await post(appFor(new FakeMcpClient(() => coded('other'))))).status).toBe(502);
    expect((await post(appFor(new FakeMcpClient(() => errorResult('boom'))))).status).toBe(502);
    const thrower = new FakeMcpClient(() => {
      throw new Error('crash');
    });
    expect((await post(appFor(thrower))).status).toBe(502);
    expect((await post(appFor(new FakeMcpClient(() => json([1]))))).status).toBe(502);
  });
});

// **Validates: Requirements 10.1, 10.2, 12.10**
describe('arrange_bed Groundskeeper access', () => {
  it('is in the default Tool_Allowlist and the converted tool list', () => {
    expect(DEFAULT_TOOL_ALLOWLIST).toContain('arrange_bed');
    const defs = [...DEFAULT_TOOL_ALLOWLIST, 'list_designs'].map((name) => ({
      name,
      description: '',
      inputSchema: { type: 'object' as const },
    }));
    const names = mcpToolsToClaudeTools(defs, DEFAULT_TOOL_ALLOWLIST).tools.map((t) => t.name);
    expect(names).toContain('arrange_bed');
    expect(names).not.toContain('list_designs');
  });

  it('has numbered rule 27 in the system prompt', () => {
    const rule27 = buildSystemPrompt({ id: ID, name: 'Yard', width: 10, depth: 10, northAngle: 0, items: [] } as never).split('\n').find((l) => l.startsWith('27. '));
    expect(rule27).toBeDefined();
    expect(rule27).toContain('call arrange_bed');
    expect(rule27).toContain('does_not_fit');
    expect(rule27).toContain('call check_design');
  });
});
