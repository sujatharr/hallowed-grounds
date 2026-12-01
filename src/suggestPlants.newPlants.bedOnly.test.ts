/**
 * designer-fit task 3.3: the four plants added in task 3.2 can appear in bed-only
 * suggest_plants results and carry a boolean `fits`.
 */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JsonPlantCatalogue, loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

type Res = { isError?: boolean; structuredContent?: Record<string, any> };

const NEW_IDS = ['canna_lily', 'dwarf_ixora', 'dwarf_golden_penda', 'pentas'];
const rect = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;
let store: DesignStore;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-newplants-bedonly-'));
  store = new DesignStore(dir);
  await store.init();
  // A catalogue of the four new plants only, so the default bed-only call (no limit, style or
  // Brief: the legacy shape) cannot cut them off.
  const newOnly = new JsonPlantCatalogue(
    loadCatalogue()
      .searchPlants({})
      .filter((p) => NEW_IDS.includes(p.id)),
  );
  const server = createServer(store, newOnly);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  closeAll = async () => {
    await client.close();
    await server.close();
  };
});

afterEach(async () => {
  await closeAll();
  await rm(dir, { recursive: true, force: true });
});

async function call(name: string, args: Record<string, unknown>): Promise<Res> {
  const r = (await client.callTool({ name, arguments: args })) as Res;
  expect(r.isError, name).toBeFalsy();
  return r;
}

describe('bed-only suggest_plants with the four new plants', () => {
  it('can return each new plant, each with a boolean fits', async () => {
    const created = await call('create_design', {
      name: 'New plants yard',
      postcode: '4000',
      lot_boundary: rect(0, 0, 30, 30),
    });
    const id: string = created.structuredContent!.id;
    await call('add_bed', { design_id: id, name: 'Open bed', polygon: rect(1, 1, 7, 7), surface: 'mulch' });
    const loaded = await store.load(id);
    if (loaded.status !== 'ok') throw new Error('could not load design');
    const bedId = loaded.design.beds[0]!.id;

    const r = await call('suggest_plants', { design_id: id, bed_id: bedId });
    const suggestions = (r.structuredContent!.suggestions ?? []) as Array<{ id: string; fits?: unknown }>;
    for (const plantId of NEW_IDS) {
      const found = suggestions.find((s) => s.id === plantId);
      expect(found, `${plantId} in bed-only results`).toBeDefined();
      expect(typeof found!.fits, `${plantId} fits`).toBe('boolean');
    }
  });
});
