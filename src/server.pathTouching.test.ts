/**
 * Bug condition exploration test for the empty-chat-reply bugfix (Bug 3).
 * A path that touches or overlaps a bed and the house, inside the lot, must be accepted.
 * A path outside the lot must still be rejected.
 * If this passes on unfixed code the defect is "not reproduced" and the test is a preservation test.
 *
 * **Validates: Requirements 1.6, 2.6, 3.7**
 */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
};

const rect = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-path-'));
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

const call = async (name: string, args: Record<string, unknown>) =>
  (await client.callTool({ name, arguments: args })) as Res;

async function seedDesign(): Promise<string> {
  const created = await call('create_design', {
    name: 'Path test',
    postcode: '4000',
    lot_boundary: rect(0, 0, 20, 20),
  });
  const id: string = created.structuredContent!.id;
  const house = await call('add_structure', { design_id: id, name: 'House', type: 'house', polygon: rect(12, 12, 18, 18) });
  expect(house.isError, JSON.stringify(house.content)).toBeFalsy();
  const bed = await call('add_bed', { design_id: id, name: 'Bed', polygon: rect(2, 2, 6, 6), surface: 'mulch' });
  expect(bed.isError, JSON.stringify(bed.content)).toBeFalsy();
  return id;
}

describe('Bug 3: path touching or overlapping beds and the house', () => {
  it('accepts a path that overlaps the bed and the house, inside the lot', async () => {
    const id = await seedDesign();
    // From inside the bed corner, across the lawn, into the house wall.
    const res = await call('add_structure', {
      design_id: id,
      name: 'Path',
      type: 'path',
      polygon: rect(5, 5, 13, 13),
    });
    expect(res.isError, `path rejected: ${JSON.stringify(res.content)}`).toBeFalsy();
  });

  it('accepts a path that overlaps the house but no bed', async () => {
    const id = await seedDesign();
    const res = await call('add_structure', {
      design_id: id,
      name: 'House path',
      type: 'path',
      polygon: rect(10, 10, 14, 14),
    });
    expect(res.isError, `house-overlap path rejected: ${JSON.stringify(res.content)}`).toBeFalsy();
  });

  it('accepts a path that only touches the bed edge and the house edge', async () => {
    const id = await seedDesign();
    const res = await call('add_structure', {
      design_id: id,
      name: 'Edge path',
      type: 'path',
      polygon: rect(6, 6, 12, 12),
    });
    expect(res.isError, `edge-touching path rejected: ${JSON.stringify(res.content)}`).toBeFalsy();
  });

  it('still rejects a path outside the lot', async () => {
    const id = await seedDesign();
    const res = await call('add_structure', {
      design_id: id,
      name: 'Far path',
      type: 'path',
      polygon: rect(18, 18, 25, 25),
    });
    expect(res.isError).toBe(true);
  });
});
