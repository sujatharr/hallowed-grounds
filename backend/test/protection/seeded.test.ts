import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/app.js';
import { DEFAULT_TOOL_ALLOWLIST } from '../../src/config.js';
import { mcpToolsToClaudeTools } from '../../src/mcp/toolConversion.js';
import type { McpToolDef } from '../../src/mcp/types.js';
import { FakeClaudeClient, FakeMcpClient, okResult, response, textBlock } from '../helpers/fakes.js';
import { loadProtectionConfig } from '../../src/protection/config.js';
import {
  EMPTY_REGISTRY,
  READ_ONLY_TOOLS,
  SEEDED_MESSAGE,
  SeededRegistry,
  isChangingTool,
} from '../../src/protection/seeded.js';

const CODE = 'real-code-123';
const HEADER = 'X-Access-Code';
const SEEDED_ID = '00000000-0000-4000-8000-000000000000';
const OTHER_ID = '11111111-1111-4111-8111-111111111111';

describe('SeededRegistry', () => {
  it('has() is true for a given id and false for another', () => {
    const reg = new SeededRegistry([SEEDED_ID]);
    expect(reg.has(SEEDED_ID)).toBe(true);
    expect(reg.has(OTHER_ID)).toBe(false);
    expect(reg.size).toBe(1);
  });

  it('EMPTY_REGISTRY has nothing', () => {
    expect(EMPTY_REGISTRY.size).toBe(0);
    expect(EMPTY_REGISTRY.has(SEEDED_ID)).toBe(false);
  });
});

describe('isChangingTool', () => {
  it('lists the expected read-only tools', () => {
    expect([...READ_ONLY_TOOLS].sort()).toEqual(
      [
        'check_design',
        'create_draft',
        'find_spot',
        'get_design',
        'get_sun_map',
        'list_designs',
        'list_styles',
        'suggest_plants',
      ].sort(),
    );
  });

  it.each([
    'get_design',
    'check_design',
    'get_sun_map',
    'list_styles',
    'suggest_plants',
    'find_spot',
    'list_designs',
    'create_draft',
  ])('%s is not a changing tool', (name) => {
    expect(isChangingTool(name)).toBe(false);
  });

  it.each(['place_plant', 'add_bed', 'remove_item', 'apply_layout', 'set_brief', 'clear_plants', 'brand_new_tool'])(
    '%s is a changing tool',
    (name) => {
      expect(isChangingTool(name)).toBe(true);
    },
  );
});

const schema = { type: 'object', properties: {} };
const mcpToolDefs: McpToolDef[] = ['create_design', 'list_designs', 'get_design'].map((name) => ({
  name,
  description: name,
  inputSchema: schema,
}));
const { tools } = mcpToolsToClaudeTools(mcpToolDefs, DEFAULT_TOOL_ALLOWLIST);

const designReply = () => okResult(JSON.stringify({ id: OTHER_ID, name: 'Plot', beds: [] }));

function setup(registry: SeededRegistry) {
  const mcp = new FakeMcpClient(designReply, mcpToolDefs);
  const claude = new FakeClaudeClient([response(textBlock('Hi'))], true);
  const protection = {
    config: loadProtectionConfig({ DEMO_ACCESS_CODE: CODE }),
    limiter: { tryAcquire: () => ({ ok: true }) },
    apiLimiter: { tryAcquire: () => ({ ok: true }) },
    seeded: registry,
  } as never;
  const app = buildApp({ mcp, claude, tools, protection } as never);
  const send = (method: string, path: string, code?: string) => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (code !== undefined) headers[HEADER] = code;
    const body = method === 'GET' || method === 'DELETE' ? undefined : '{}';
    return Promise.resolve(app.request(path, { method, headers, body }));
  };
  return { mcp, send };
}

// Non-GET routes of the table in accessGuard.test.ts that carry a design id.
const routesFor = (id: string): Array<[string, string]> => [
  ['PUT', `/api/designs/${id}/pets`],
  ['PUT', `/api/designs/${id}/structures/s1/louvres`],
  ['DELETE', `/api/designs/${id}/items/i1`],
  ['PUT', `/api/designs/${id}/items/i1/keep`],
  ['POST', `/api/designs/${id}/clear-plants`],
  ['POST', `/api/designs/${id}/beds/b1/arrange`],
];

describe('seeded 403 on design routes', () => {
  describe.each(routesFor(SEEDED_ID))('%s %s on a seeded id', (method, path) => {
    it('gives 403 with the demo message and does not call MCP', async () => {
      const { mcp, send } = setup(new SeededRegistry([SEEDED_ID]));
      const res = await send(method, path, CODE);
      expect(res.status).toBe(403);
      expect(await res.json()).toEqual({ error: SEEDED_MESSAGE });
      expect(mcp.calls).toHaveLength(0);
    });

    it('gives 401, not 403, without the code', async () => {
      const { send } = setup(new SeededRegistry([SEEDED_ID]));
      const res = await send(method, path);
      expect(res.status).toBe(401);
    });

    it('is not 403 with an empty registry (seeding off)', async () => {
      const { send } = setup(EMPTY_REGISTRY);
      const res = await send(method, path, CODE);
      expect(res.status).not.toBe(403);
    });
  });

  describe.each(routesFor(OTHER_ID))('%s %s on an unseeded id', (method, path) => {
    it('is not 403 with the right code', async () => {
      const { send } = setup(new SeededRegistry([SEEDED_ID]));
      const res = await send(method, path, CODE);
      expect(res.status).not.toBe(403);
    });
  });

  it('POST /api/designs (create) is not 403', async () => {
    const { send } = setup(new SeededRegistry([SEEDED_ID]));
    const res = await send('POST', '/api/designs', CODE);
    expect(res.status).not.toBe(403);
  });

  it.each([
    `/api/designs/${SEEDED_ID}`,
    `/api/designs/${SEEDED_ID}/check`,
    `/api/designs/${SEEDED_ID}/sun-map?season=summer`,
  ])('GET %s is not 403', async (path) => {
    const { send } = setup(new SeededRegistry([SEEDED_ID]));
    const res = await send('GET', path);
    expect(res.status).not.toBe(403);
  });
});
