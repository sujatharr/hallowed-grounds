/**
 * Preservation tests for the empty-chat-reply bugfix (Property 2, Bug 3 side).
 * Written on UNFIXED code and expected to pass before and after the fix.
 * They deliberately do NOT assert that a path overlapping a bed is rejected,
 * because the fix allows that.
 *
 * **Validates: Requirements 3.7**
 */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import fc from 'fast-check';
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

const NON_PATH_OBSTACLES = ['house', 'shed'] as const;

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-pathpres-'));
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

const text = (r: Res) => (r.content ?? []).map((c) => c.text ?? '').join('');

/** Lot 0..30. House [12,18]^2, bed [2,6]^2. */
async function seedDesign(): Promise<string> {
  const created = await call('create_design', {
    name: 'Preservation',
    postcode: '4000',
    lot_boundary: rect(0, 0, 30, 30),
  });
  const id: string = created.structuredContent!.id;
  const house = await call('add_structure', { design_id: id, name: 'House', type: 'house', polygon: rect(12, 12, 18, 18) });
  expect(house.isError, text(house)).toBeFalsy();
  const bed = await call('add_bed', { design_id: id, name: 'Bed', polygon: rect(2, 2, 6, 6), surface: 'mulch' });
  expect(bed.isError, text(bed)).toBeFalsy();
  return id;
}

describe('Preservation: add_structure rules other than path/bed and path/house overlap', () => {
  it('rejects a non-path structure that overlaps a bed, with the same message', async () => {
    for (const type of NON_PATH_OBSTACLES) {
      const id = await seedDesign();
      const r = await call('add_structure', { design_id: id, name: 'Over', type, polygon: rect(4, 4, 8, 8) });
      expect(r.isError).toBe(true);
      expect(text(r)).toBe('Structure overlaps bed "Bed"; structure not added.');
    }
  });

  it('rejects a non-path structure that overlaps an obstacle, with the same message', async () => {
    const id = await seedDesign();
    const r = await call('add_structure', { design_id: id, name: 'Shed', type: 'shed', polygon: rect(16, 16, 22, 22) });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe('Structure overlaps obstacle "House"; structure not added.');
  });

  it('rejects an enclosure that only partly covers a bed', async () => {
    const id = await seedDesign();
    const r = await call('add_structure', { design_id: id, name: 'Net', type: 'netted_enclosure', polygon: rect(4, 4, 8, 8) });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe(
      'Enclosure partly covers bed "Bed"; enclosure not added. It must fully cover the bed or not touch its interior.',
    );
  });

  it('accepts an enclosure that fully covers a bed', async () => {
    const id = await seedDesign();
    const r = await call('add_structure', { design_id: id, name: 'Net', type: 'netted_enclosure', polygon: rect(1, 1, 7, 7) });
    expect(r.isError, text(r)).toBeFalsy();
  });

  it('rejects a path outside the lot, and a duplicate name', async () => {
    const id = await seedDesign();
    const out = await call('add_structure', { design_id: id, name: 'Far', type: 'path', polygon: rect(28, 28, 35, 35) });
    expect(out.isError).toBe(true);

    const first = await call('add_structure', { design_id: id, name: 'Walk', type: 'path', polygon: rect(20, 2, 25, 4) });
    expect(first.isError, text(first)).toBeFalsy();
    const dup = await call('add_structure', { design_id: id, name: 'Walk', type: 'path', polygon: rect(20, 6, 25, 8) });
    expect(dup.isError).toBe(true);
    expect(text(dup)).toBe('A structure named "Walk" already exists in the Design; structure not added.');
  });

  it('property: a non-path obstacle rectangle overlapping the bed interior is always rejected', async () => {
    const id = await seedDesign();
    await fc.assert(
      fc.asyncProperty(
        fc.constantFrom(...NON_PATH_OBSTACLES),
        fc.integer({ min: 3, max: 5 }), // x0 inside bed (2..6)
        fc.integer({ min: 3, max: 5 }), // y0 inside bed
        fc.integer({ min: 1, max: 6 }),
        fc.integer({ min: 1, max: 6 }),
        async (type, x0, y0, w, h) => {
          const r = await call('add_structure', {
            design_id: id,
            name: 'Prop',
            type,
            polygon: rect(x0, y0, x0 + w, y0 + h),
          });
          expect(r.isError).toBe(true);
          expect(text(r)).toBe('Structure overlaps bed "Bed"; structure not added.');
        },
      ),
      { numRuns: 25 },
    );
  });
});
