/**
 * apply_layout on a Draft of My yard, through a real MCP client and server (in-process transport).
 * The client calls listTools first, as the backend does at startup. That caches the output schemas,
 * and from then on the client rejects any result whose structuredContent does not match the schema,
 * error results included. A rejected layout must therefore reach the client as a normal error
 * result that carries the failures list as a second text block.
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { myYard } from './fixtures/myYard.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

const catalogue = loadCatalogue();
const box = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** The backend's MCP call limit: its connect timeout. A call must return well inside it. */
const MCP_TIMEOUT_MS = 10_000;

const designerLayout = (plant?: string) => {
  const plants = (id: string, count = 1) => [{ plantId: plant ?? id, count }];
  return {
    structures: [
      { name: 'Patio', type: 'patio', polygon: box(2.5, 25, 6, 28.5) },
      { name: 'Roof', type: 'louvred_roof', polygon: box(4, 25, 6, 28.5) },
    ],
    beds: [
      { name: 'Garlic', polygon: box(14.5, 0, 18.5, 1.5), plants: plants('society_garlic', 3) },
      { name: 'Rosemary S', polygon: box(3, 28.5, 6, 30.5), plants: plants('rosemary', 2) },
      { name: 'Oregano', polygon: box(18, 29.5, 20, 31), plants: plants('oregano', 2) },
      { name: 'Rosemary N', polygon: box(17.5, 5.5, 19.5, 11.5), plants: plants('rosemary', 3) },
      {
        name: 'Citrus',
        polygon: box(17.5, 19.5, 19.5, 23.5),
        plants: [
          { plantId: plant ?? 'meyer_lemon', count: 1 },
          { plantId: plant ?? 'tahitian_lime', count: 1 },
        ],
      },
    ],
  };
};

type Res = { isError?: boolean; content?: Array<{ type: string; text?: string }>; structuredContent?: unknown };

describe('apply_layout on a My yard Draft, through MCP with output schemas cached', () => {
  let dir: string;
  let client: Client;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-myyard-mcp-'));
    await writeFile(path.join(dir, `${myYard.id}.json`), JSON.stringify(myYard));
    const store = new DesignStore(dir);
    await store.init();
    const server = createServer(store, catalogue);
    const [ct, st] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([server.connect(st), client.connect(ct)]);
    await client.listTools();
  });

  afterAll(async () => {
    await client.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  async function newDraft(): Promise<string> {
    const d = (await client.callTool({ name: 'create_draft', arguments: { design_id: myYard.id, name: 'Draft' } })) as Res;
    return (d.structuredContent as { id: string }).id;
  }

  async function timedApply(layout: unknown): Promise<{ r: Res; ms: number }> {
    const design_id = await newDraft();
    const t0 = Date.now();
    const r = (await client.callTool({ name: 'apply_layout', arguments: { design_id, layout } })) as Res;
    return { r, ms: Date.now() - t0 };
  }

  it('returns a rejected layout as an error result, with the whole failures list in the second text block', async () => {
    const { r } = await timedApply(designerLayout());
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toBeUndefined();
    expect(r.content).toHaveLength(2);
    const listed = JSON.parse(r.content![1]!.text!) as { failures: Array<{ item: string; kind: string }> };
    expect(listed.failures).toEqual([expect.objectContaining({ item: 'Citrus', kind: 'does_not_fit' })]);
  });

  it('returns sun mismatches with suggested plant ids, as an error result, within the MCP timeout', async () => {
    const { r, ms } = await timedApply(designerLayout('blushing_bromeliad'));
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toBeUndefined();
    const listed = JSON.parse(r.content![1]!.text!) as { failures: Array<{ kind: string; details?: { suggestedPlantIds?: string[] } }> };
    const sun = listed.failures.filter((f) => f.kind === 'plant_sun_mismatch');
    expect(sun.length).toBeGreaterThan(0);
    for (const f of sun) {
      expect(Array.isArray(f.details?.suggestedPlantIds)).toBe(true);
      for (const id of f.details!.suggestedPlantIds!) expect(catalogue.getPlant(id), id).toBeDefined();
    }
    expect(ms).toBeLessThan(MCP_TIMEOUT_MS);
  });

  it('returns within the MCP timeout for the designer layout', async () => {
    const { ms } = await timedApply(designerLayout());
    expect(ms).toBeLessThan(MCP_TIMEOUT_MS);
  });
});
