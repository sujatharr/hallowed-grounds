// Feature: designer-polish (task 23.6). PUT /api/designs/:id/items/:itemId/keep calls set_keep and forwards the result.
// **Validates: Requirements 13.3, 13.9, 13.10, 13.11**
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { FakeClaudeClient, FakeMcpClient, errorResult } from './helpers/fakes.js';
import type { McpCallResult } from '../src/mcp/types.js';

const DESIGN_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const design = { id: DESIGN_ID, name: 'Yard', postcode: '4000', northAngle: 0, lotBoundary: [], structures: [], beds: [], plantPlacements: [] };

function app(handler: (name: string, args: Record<string, unknown>) => McpCallResult) {
  const mcp = new FakeMcpClient(handler);
  return { app: buildApp({ mcp, claude: new FakeClaudeClient(), tools: [] }), mcp };
}

const put = (a: ReturnType<typeof buildApp>, path: string, body: unknown) =>
  a.request(path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: typeof body === 'string' ? body : JSON.stringify(body) });

describe('PUT /api/designs/:id/items/:itemId/keep', () => {
  it('calls set_keep with the ids and the flag, and returns the Design unchanged', async () => {
    const { app: a, mcp } = app(() => ({ content: [{ type: 'text', text: JSON.stringify(design) }], structuredContent: design }));
    const res = await put(a, `/api/designs/${DESIGN_ID}/items/palm-1/keep`, { keep: false });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(design);
    expect(mcp.calls).toEqual([{ name: 'set_keep', args: { design_id: DESIGN_ID, item_id: 'palm-1', keep: false } }]);
  });

  it('passes keep true as well', async () => {
    const { app: a, mcp } = app(() => ({ content: [], structuredContent: design }));
    await put(a, `/api/designs/${DESIGN_ID}/items/bed-1/keep`, { keep: true });
    expect(mcp.calls[0]!.args.keep).toBe(true);
  });

  it('rejects a bad design id, a missing item id, bad JSON and a keep that is not a boolean, without calling the MCP server', async () => {
    const { app: a, mcp } = app(() => ({ content: [], structuredContent: design }));
    expect((await put(a, '/api/designs/not-an-id/items/x/keep', { keep: true })).status).toBe(400);
    expect((await put(a, `/api/designs/${DESIGN_ID}/items/%20/keep`, { keep: true })).status).toBe(400);
    expect((await put(a, `/api/designs/${DESIGN_ID}/items/x/keep`, '{not json')).status).toBe(400);
    expect((await put(a, `/api/designs/${DESIGN_ID}/items/x/keep`, { keep: 'yes' })).status).toBe(400);
    expect((await put(a, `/api/designs/${DESIGN_ID}/items/x/keep`, [true])).status).toBe(400);
    expect(mcp.calls).toEqual([]);
  });

  it('answers 404 for a design or an item the server does not know, from the error code', async () => {
    const withCode = (code: string): McpCallResult => ({ ...errorResult('nope'), _meta: { code } });
    const noDesign = app(() => withCode('design_not_found'));
    expect((await put(noDesign.app, `/api/designs/${DESIGN_ID}/items/x/keep`, { keep: true })).status).toBe(404);
    const noItem = app(() => withCode('item_not_found'));
    expect((await put(noItem.app, `/api/designs/${DESIGN_ID}/items/x/keep`, { keep: true })).status).toBe(404);
  });

  it('answers 502 for any other error and 503 when the MCP server is down', async () => {
    const other = app(() => errorResult('boom'));
    expect((await put(other.app, `/api/designs/${DESIGN_ID}/items/x/keep`, { keep: true })).status).toBe(502);
    const mcp = Object.assign(new FakeMcpClient(), { available: false });
    const down = buildApp({ mcp, claude: new FakeClaudeClient(), tools: [] });
    expect((await put(down, `/api/designs/${DESIGN_ID}/items/x/keep`, { keep: true })).status).toBe(503);
  });
});
