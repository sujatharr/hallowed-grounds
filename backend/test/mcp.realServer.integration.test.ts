import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GroundskeeperMcpClient } from '../src/mcp/client.js';
import type { McpCallResult } from '../src/mcp/types.js';

// Integration: the backend's real MCP client talks to the built root server (dist/index.js).
// The SDK client validates structuredContent against the outputSchema from listTools, so an
// output-schema mismatch surfaces here as a thrown error, which the agent loop shows as a red x.

const here = path.dirname(fileURLToPath(import.meta.url));
const SERVER_PATH = path.resolve(here, '../../dist/index.js');
const TIMEOUT_MS = 30_000;

const square = (x: number, y: number, s: number) => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

/** Mirrors the status mapping in src/agent/loop.ts: a throw or isError is 'error', else 'ok'. */
async function statusOf(
  mcp: GroundskeeperMcpClient,
  name: string,
  args: Record<string, unknown>,
): Promise<{ status: 'ok' | 'error'; result?: McpCallResult; message?: string }> {
  try {
    const result = await mcp.callTool(name, args);
    return { status: result.isError === true ? 'error' : 'ok', result };
  } catch (err) {
    return { status: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}

describe('real MCP server through the backend McpClient', () => {
  let dir: string;
  const mcp = new GroundskeeperMcpClient();

  beforeAll(async () => {
    if (!existsSync(SERVER_PATH)) {
      throw new Error(`Root dist/index.js is missing at ${SERVER_PATH}. Run "npm run build" in the repo root first.`);
    }
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-backend-int-'));
    await mcp.connect(SERVER_PATH, 20_000, { dataDir: dir });
  }, TIMEOUT_MS);

  afterAll(async () => {
    await mcp.close();
    if (dir) await rm(dir, { recursive: true, force: true });
  }, TIMEOUT_MS);

  it(
    'every tool call succeeds with no output-schema error and maps to status ok',
    async () => {
      const tools = (await mcp.listTools()).map((t) => t.name);
      for (const t of ['create_design', 'add_bed', 'place_plant', 'suggest_plants', 'check_design', 'set_pets']) {
        expect(tools).toContain(t);
      }

      const step = async (name: string, args: Record<string, unknown>) => {
        const r = await statusOf(mcp, name, args);
        expect(r.message, `${name} threw (output-schema validation?): ${r.message}`).toBeUndefined();
        expect(r.status, `${name} returned ${JSON.stringify(r.result?.content)}`).toBe('ok');
        return r.result!.structuredContent as Record<string, any>;
      };

      const created = await step('create_design', {
        name: 'Integration',
        postcode: '4000',
        lot_boundary: square(0, 0, 20),
        has_pets: true,
      });
      const id: string = created.id;
      const withBed = await step('add_bed', { design_id: id, name: 'Bed', polygon: square(2, 2, 6), surface: 'mulch' });
      const bedId: string = withBed.beds[0].id;

      const chives = await step('place_plant', { design_id: id, bed_id: bedId, plant_id: 'chives', position: [3, 3] });
      expect(Array.isArray(chives.warnings)).toBe(true);
      const unlisted = await step('place_plant', {
        design_id: id,
        bed_id: bedId,
        plant_id: 'vietnamese_mint',
        position: [6, 6],
      });
      expect(unlisted.plantPlacements).toHaveLength(2);

      const suggestions = await step('suggest_plants', { design_id: id, bed_id: bedId });
      expect(suggestions.suggestions.length).toBeGreaterThan(0);
      const checked = await step('check_design', { design_id: id });
      expect(checked.warnings.some((w: any) => w.kind === 'pet_toxic')).toBe(true);
      const off = await step('set_pets', { design_id: id, has_pets: false });
      expect(off.hasPets).toBe(false);
    },
    TIMEOUT_MS,
  );

  it(
    'a rejected apply_layout is an error result (not a thrown error) with the failures list, within the timeout',
    async () => {
      const created = await mcp.callTool('create_design', {
        name: 'Rejected layout',
        postcode: '4000',
        lot_boundary: square(0, 0, 20),
      });
      const draft = await mcp.callTool('create_draft', {
        design_id: (created.structuredContent as { id: string }).id,
        name: 'Draft',
      });
      const draftId = (draft.structuredContent as { id: string }).id;
      const layout = { beds: [{ name: 'Tiny', polygon: square(1, 1, 1), plants: [{ plantId: 'chives', count: 40 }] }] };

      const started = Date.now();
      const r = await statusOf(mcp, 'apply_layout', { design_id: draftId, layout });
      expect(r.message, `apply_layout threw: ${r.message}`).toBeUndefined();
      expect(Date.now() - started).toBeLessThan(10_000);
      expect(r.status).toBe('error');
      const blocks = r.result!.content ?? [];
      expect(blocks).toHaveLength(2);
      const listed = JSON.parse(blocks[1]!.text as string) as { failures: Array<{ kind: string }> };
      expect(listed.failures.map((f) => f.kind)).toEqual(['does_not_fit']);
    },
    TIMEOUT_MS,
  );
});
