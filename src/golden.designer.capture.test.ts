/**
 * Goldens are captured ONCE from the unmodified code and are NEVER regenerated.
 * A golden file is written only if it does not exist yet; if it exists this
 * test does nothing for that file. Do not delete a golden to "refresh" it.
 * The preservation tests (task 1.2) read these files and compare field by field.
 *
 * Files live in src/golden/ with the prefix `designer.`. Design ids are random
 * UUIDs, so they are replaced with stable tokens (id-1, id-2, ...) in order of
 * first appearance. The year is fixed so check_design does not depend on today's date.
 *
 * suggest_plants has no `limit` input before this feature (it always returns up
 * to MAX_SUGGESTIONS, ranked). The "limit" goldens are therefore the first N
 * entries of that ranking for N = 1, 3, 5 and 10, which is what a limit must keep.
 *
 * Feature: designer, task 1.1.
 * **Validates: Requirements 4.15, 5.8, 7.26, 9.2, 9.3, 9.8**
 */
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

const GOLDEN_YEAR = 2025;
const GOLDEN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'golden');
const GOLDEN_FILES = {
  check: path.join(GOLDEN_DIR, 'designer.check.golden.json'),
  suggest: path.join(GOLDEN_DIR, 'designer.suggest.golden.json'),
  list: path.join(GOLDEN_DIR, 'designer.list.golden.json'),
};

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

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g;

/** Replace each distinct UUID with id-N in order of first appearance, then pretty-print. */
function stable(value: unknown): string {
  const seen = new Map<string, string>();
  const json = JSON.stringify(value, null, 2).replace(UUID, (m) => {
    if (!seen.has(m)) seen.set(m, `id-${seen.size + 1}`);
    return seen.get(m)!;
  });
  return `${json}\n`;
}

let dir: string;
let client: Client;
let store: DesignStore;
let closeAll: () => Promise<void>;
const catalogue = loadCatalogue();

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-golden-designer-'));
  store = new DesignStore(dir);
  await store.init();
  const server = createServer(store, catalogue);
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

const text = (r: Res) => (r.content ?? []).map((c) => c.text ?? '').join('');

async function call(name: string, args: Record<string, unknown>): Promise<Res> {
  const r = (await client.callTool({ name, arguments: args })) as Res;
  expect(r.isError, `${name}: ${text(r)}`).toBeFalsy();
  return r;
}

async function loadDesign(id: string) {
  const loaded = await store.load(id);
  if (loaded.status !== 'ok') throw new Error(`could not load design ${id}`);
  return loaded.design;
}

/** A fixed design with a house, a fence, three beds of different sizes and sun, and placements. */
async function buildDesign(): Promise<string> {
  const created = await call('create_design', {
    name: 'Designer golden yard',
    postcode: '4000',
    lot_boundary: rect(0, 0, 30, 30),
    has_pets: true,
  });
  const id: string = created.structuredContent!.id;
  await call('add_structure', { design_id: id, name: 'House', type: 'house', polygon: rect(10, 10, 18, 18) });
  await call('add_structure', { design_id: id, name: 'Shed', type: 'shed', polygon: rect(24, 2, 27, 5), height: 2.4 });
  await call('add_structure', { design_id: id, name: 'Fence', type: 'fence', polygon: rect(2, 29, 12, 29.2) });

  await call('add_bed', { design_id: id, name: 'Open bed', polygon: rect(1, 1, 7, 7), surface: 'mulch' });
  await call('add_bed', { design_id: id, name: 'House shade bed', polygon: rect(10.5, 18.5, 14.5, 20.5), surface: 'mulch' });
  await call('add_bed', { design_id: id, name: 'Small bed', polygon: rect(20, 20, 22, 22), surface: 'gravel' });

  const stored = await loadDesign(id);
  const open = stored.beds.find((b) => b.name === 'Open bed')!.id;
  const shade = stored.beds.find((b) => b.name === 'House shade bed')!.id;
  await call('place_plant', { design_id: id, bed_id: open, plant_id: 'basil', position: [2, 2] });
  await call('place_plant', { design_id: id, bed_id: open, plant_id: 'rosemary', position: [5, 5] });
  await call('place_plant', { design_id: id, bed_id: shade, plant_id: 'basil', position: [12, 19.5] });
  return id;
}

describe('designer golden capture (unmodified code, write-once)', () => {
  it('writes each golden only if it does not exist', async () => {
    await mkdir(GOLDEN_DIR, { recursive: true });
    const id = await buildDesign();
    const design = await loadDesign(id);

    if (!existsSync(GOLDEN_FILES.check)) {
      await writeFile(GOLDEN_FILES.check, stable(checkDesign(design, catalogue, GOLDEN_YEAR)), { flag: 'wx' });
    }

    if (!existsSync(GOLDEN_FILES.suggest)) {
      const perBed: Record<string, unknown> = {};
      for (const bed of design.beds) {
        const r = await call('suggest_plants', { design_id: id, bed_id: bed.id });
        const suggestions = (r.structuredContent!.suggestions ?? []) as unknown[];
        perBed[bed.name] = {
          suggestions,
          limits: {
            '1': suggestions.slice(0, 1),
            '3': suggestions.slice(0, 3),
            '5': suggestions.slice(0, 5),
            '10': suggestions.slice(0, 10),
          },
        };
      }
      const petSafe = await call('suggest_plants', {
        design_id: id,
        bed_id: design.beds[0]!.id,
        pet_safe: true,
      });
      perBed['Open bed (pet_safe)'] = { suggestions: petSafe.structuredContent!.suggestions ?? [] };
      await writeFile(GOLDEN_FILES.suggest, stable(perBed), { flag: 'wx' });
    }

    if (!existsSync(GOLDEN_FILES.list)) {
      const r = await call('list_designs', {});
      await writeFile(GOLDEN_FILES.list, stable(r.structuredContent), { flag: 'wx' });
    }

    for (const file of Object.values(GOLDEN_FILES)) expect(existsSync(file), file).toBe(true);
  });
});
