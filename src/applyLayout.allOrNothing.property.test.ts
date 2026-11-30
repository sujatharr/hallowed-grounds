// Feature: designer, Property 20: a rejected apply_layout changes nothing (all-or-nothing)
// Validates: Requirements 6.3, 6.4, 6.11
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const DRAFT_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const ORIGINAL_ID = '7f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a22';

const box = (x0: number, y0: number, x1: number, y1: number): Array<[number, number]> => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const makeDraft = (): Design =>
  ({
    id: DRAFT_ID,
    name: 'Draft',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: box(0, 0, 20, 20),
    structures: [
      { id: 'st-house', name: 'House', type: 'house', polygon: box(2, 2, 6, 6), height: 4, keep: true },
      { id: 'st-shed', name: 'Shed', type: 'shed', polygon: box(16, 2, 18, 4), height: 2 },
    ],
    beds: [
      { id: 'bd-kept', name: 'Front bed', polygon: box(10, 10, 13, 13), surface: 'mulch', keep: true },
      { id: 'bd-old', name: 'Old bed', polygon: box(1, 14, 4, 17), surface: 'mulch' },
    ],
    plantPlacements: [],
    trees: [
      { id: 'tr-kept', name: 'Palm', position: [16, 16], height: 3, spread: 2, kind: 'palm', castsShade: true, keep: true },
    ],
    hasPets: false,
    draftOf: ORIGINAL_ID,
  }) as unknown as Design;

type Layout = Record<string, unknown[]>;

/** Valid items that may sit alongside the one bad item. */
const validParts = fc.record({
  patio: fc.boolean(),
  lawn: fc.boolean(),
  tree: fc.boolean(),
  herbs: fc.boolean(),
  removeShed: fc.boolean(),
  removeOldBed: fc.boolean(),
});

/** One reason for rejection, with varied parameters. */
const badPart = fc.oneof(
  fc.nat(20).map((k) => ({ kind: 'invalid_structure' as const, k })),
  fc.nat(20).map((k) => ({ kind: 'invalid_tree' as const, k })),
  fc.constantFrom('st-house', 'bd-kept', 'tr-kept').map((id) => ({ kind: 'kept_removal' as const, id })),
  fc.constantFrom('structure', 'bed').map((what) => ({ kind: 'kept_cover' as const, what })),
  fc.integer({ min: 20, max: 80 }).map((count) => ({ kind: 'shortfall' as const, count })),
);

type ValueOf<A> = A extends fc.Arbitrary<infer T> ? T : never;
type Bad = ValueOf<typeof badPart>;

function buildLayout(valid: ValueOf<typeof validParts>, bad: Bad): Layout {
  const layout: Layout = { structures: [], lawns: [], trees: [], beds: [], remove: [] };
  if (valid.patio) layout.structures!.push({ name: 'Patio', type: 'patio', polygon: box(14, 6, 18, 9) });
  if (valid.lawn) layout.lawns!.push({ polygon: box(7, 14, 9, 19) });
  if (valid.tree) layout.trees!.push({ name: 'Mango', position: [8, 8], height: 4, spread: 3, kind: 'broadleaf' });
  if (valid.herbs) {
    layout.beds!.push({
      name: 'Herbs',
      polygon: box(1, 8, 7, 12),
      edging: 'brick',
      plants: [{ plantId: 'chives', count: 2 }],
    });
  }
  if (valid.removeShed) layout.remove!.push('st-shed');
  if (valid.removeOldBed) layout.remove!.push('bd-old');

  switch (bad.kind) {
    case 'invalid_structure':
      layout.structures!.push({ name: 'BadStructure', type: 'shed', polygon: box(30 + bad.k, 30, 32 + bad.k, 32) });
      break;
    case 'invalid_tree':
      layout.trees!.push({ name: 'BadTree', position: [50 + bad.k, 50], height: 3, spread: 2, kind: 'palm' });
      break;
    case 'kept_removal':
      layout.remove!.push(bad.id);
      break;
    case 'kept_cover':
      if (bad.what === 'structure') {
        layout.structures!.push({ name: 'Big patio', type: 'patio', polygon: box(9, 9, 14, 14) });
      } else {
        layout.beds!.push({ name: 'Over house', polygon: box(1, 1, 7, 7), plants: [] });
      }
      break;
    case 'shortfall':
      layout.beds!.push({
        name: 'Tiny herbs',
        polygon: box(1, 8.5, 2, 9.5),
        plants: [{ plantId: 'chives', count: bad.count }],
      });
      break;
  }
  return layout;
}

type Res = { isError?: boolean; structuredContent?: Record<string, unknown> };

describe('apply_layout all-or-nothing (Property 20)', () => {
  let dir: string;
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-allornothing-'));
    await writeFile(path.join(dir, `${DRAFT_ID}.json`), JSON.stringify(makeDraft(), null, 2));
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

  it('leaves the stored Design equal to the Design before a rejected call', async () => {
    await fc.assert(
      fc.asyncProperty(validParts, badPart, async (valid, bad) => {
        const before = (await client.callTool({ name: 'get_design', arguments: { design_id: DRAFT_ID } })) as Res;
        const fileBefore = await readFile(path.join(dir, `${DRAFT_ID}.json`), 'utf8');

        const r = (await client.callTool({
          name: 'apply_layout',
          arguments: { design_id: DRAFT_ID, layout: buildLayout(valid, bad) },
        })) as Res;
        expect(r.isError).toBe(true);

        const after = (await client.callTool({ name: 'get_design', arguments: { design_id: DRAFT_ID } })) as Res;
        expect(after.structuredContent).toEqual(before.structuredContent);
        expect(await readFile(path.join(dir, `${DRAFT_ID}.json`), 'utf8')).toBe(fileBefore);
      }),
      { numRuns: 20 },
    );
  });
});
