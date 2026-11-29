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

/** Validates: Requirements 21.17, 21.19, 21.20 */

const SEED_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const MISSING_DESIGN_ID = '8b1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a33';
const MISSING_ITEM_ID = 'cc1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a77';

const seed: Design = {
  id: SEED_ID,
  name: 'Seed',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: [
    [0, 0],
    [20, 0],
    [20, 20],
    [0, 20],
  ],
  structures: [],
  beds: [],
  plantPlacements: [],
  hasPets: false,
};

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  _meta?: Record<string, unknown>;
};

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-errcode-'));
  await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(seed, null, 2));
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

const removeItem = (designId: string, itemId: string) =>
  client.callTool({ name: 'remove_item', arguments: { design_id: designId, item_id: itemId } }) as Promise<Res>;

describe('remove_item error code round trip through the MCP SDK client', () => {
  it('carries _meta.code "item_not_found" and the original message for an unknown item', async () => {
    const r = await removeItem(SEED_ID, MISSING_ITEM_ID);
    expect(r.isError).toBe(true);
    expect(r._meta?.code).toBe('item_not_found');
    expect(r.content?.[0]?.text).toBe(
      'No bed, structure or plant placement with the given item_id exists in the Design.',
    );
  });

  it('carries _meta.code "design_not_found", keeps the NOT_FOUND: prefix and message for an unknown design', async () => {
    const r = await removeItem(MISSING_DESIGN_ID, MISSING_ITEM_ID);
    expect(r.isError).toBe(true);
    expect(r._meta?.code).toBe('design_not_found');
    expect(r.content?.[0]?.text).toBe('NOT_FOUND: No design with the given design_id exists.');
  });

  it('gives the two failures different codes', async () => {
    const a = await removeItem(SEED_ID, MISSING_ITEM_ID);
    const b = await removeItem(MISSING_DESIGN_ID, MISSING_ITEM_ID);
    expect(a._meta?.code).not.toBe(b._meta?.code);
  });
});
