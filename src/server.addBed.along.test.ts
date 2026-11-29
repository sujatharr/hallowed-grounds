import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

/**
 * Bug 3 exploration (groundskeeper-behaviour): `add_bed` with `along` and no polygon.
 * MUST FAIL on unfixed code (it answers `Invalid polygon`).
 *
 * **Validates: Requirements 1.5, 2.5**
 */

const SEED_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';

const home: Design = {
  id: SEED_ID,
  name: 'Home',
  postcode: '4000',
  northAngle: 90,
  lotBoundary: [
    [0, 0],
    [20, 0],
    [20, 32],
    [0, 32],
  ],
  structures: [],
  beds: [],
  plantPlacements: [],
  hasPets: false,
};

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Design;
};

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-along-'));
  await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(home, null, 2));
  const store = new DesignStore(dir);
  await store.init();
  const server = createServer(store, loadCatalogue());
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

describe('add_bed with along', () => {
  it('places a 2 x 3 bed along the west side of Home at x 8.5..11.5, y 30..32', async () => {
    const r = (await client.callTool({
      name: 'add_bed',
      arguments: { design_id: SEED_ID, name: 'West bed', surface: 'mulch', width: 2, depth: 3, along: 'west' },
    })) as Res;
    expect(r.isError).toBeFalsy();
    const bed = r.structuredContent!.beds.find((b) => b.name === 'West bed')!;
    const xs = bed.polygon.map((p) => p[0]);
    const ys = bed.polygon.map((p) => p[1]);
    expect(Math.min(...xs)).toBeCloseTo(8.5, 9);
    expect(Math.max(...xs)).toBeCloseTo(11.5, 9);
    expect(Math.min(...ys)).toBeCloseTo(30, 9);
    expect(Math.max(...ys)).toBeCloseTo(32, 9);
  });
});
