/**
 * Goldens are captured ONCE from the unmodified code and are NEVER regenerated.
 * A golden file is written only if it does not exist yet; if it exists this
 * test does nothing for that file. Do not delete a golden to "refresh" it.
 * The preservation tests (task 1.2) read these files and compare field by field.
 *
 * Files live in src/golden/. Design ids are random UUIDs, so they are replaced
 * with stable tokens (id-1, id-2, ...) in order of first appearance. The year
 * is fixed so the sun results do not depend on today's date.
 *
 * Feature: landscape-elements, task 1.1.
 * **Validates: Requirements 12.1, 12.13, 13.2a, 19.1, 19.2, 19.4, 20.2, 20.3**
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
  all: path.join(GOLDEN_DIR, 'existing-types.check.golden.json'),
  enclosure: path.join(GOLDEN_DIR, 'enclosure.check.golden.json'),
  legacy: path.join(GOLDEN_DIR, 'legacy.check.golden.json'),
  fixture: path.join(GOLDEN_DIR, 'legacy-design.fixture.json'),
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

/** Today's shape: no trees, areas, windows or any new field. */
const LEGACY_DESIGN = {
  id: '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a22',
  name: 'Legacy yard',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: [
    [0, 0],
    [20, 0],
    [20, 25],
    [0, 25],
  ],
  structures: [
    { id: '11111111-1111-4111-8111-111111111111', name: 'House', type: 'house', polygon: rect(8, 12, 16, 20) },
    { id: '22222222-2222-4222-8222-222222222222', name: 'Shed', type: 'shed', polygon: rect(16.5, 2, 19, 4.5), height: 2.4 },
    { id: '33333333-3333-4333-8333-333333333333', name: 'Back fence', type: 'fence', polygon: rect(0, 24.8, 20, 25) },
    { id: '44444444-4444-4444-8444-444444444444', name: 'Patio', type: 'patio', polygon: rect(8, 8, 14, 11.5) },
    { id: '55555555-5555-4555-8555-555555555555', name: 'Walk', type: 'path', polygon: rect(1, 8, 2, 20) },
    { id: '66666666-6666-4666-8666-666666666666', name: 'Veg net', type: 'netted_enclosure', polygon: rect(0.5, 0.5, 6.5, 6.5) },
  ],
  beds: [
    {
      id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      name: 'Veg bed',
      polygon: rect(1, 1, 6, 6),
      surface: 'mulch',
      enclosureId: '66666666-6666-4666-8666-666666666666',
    },
    { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', name: 'Front bed', polygon: rect(9, 1, 14, 5), surface: 'gravel' },
  ],
  plantPlacements: [
    {
      id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
      plantId: 'basil',
      bedId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      position: [2, 2],
      spread: 0.4,
    },
    {
      id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      plantId: 'rosemary',
      bedId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
      position: [11, 3],
      spread: 1,
    },
  ],
  hasPets: true,
};

let dir: string;
let client: Client;
let store: DesignStore;
let closeAll: () => Promise<void>;
const catalogue = loadCatalogue();

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-golden-'));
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

/** Every existing structure type except enclosures, with default and raised heights. */
async function buildExistingTypesDesign(): Promise<string> {
  const created = await call('create_design', {
    name: 'Golden existing types',
    postcode: '4000',
    lot_boundary: rect(0, 0, 30, 30),
    has_pets: true,
  });
  const id: string = created.structuredContent!.id;
  const structure = (name: string, type: string, polygon: number[][], height?: number) =>
    call('add_structure', { design_id: id, name, type, polygon, ...(height === undefined ? {} : { height }) });

  await structure('House', 'house', rect(12, 12, 18, 18));
  await structure('Shed', 'shed', rect(22, 2, 25, 5));
  await structure('Fence', 'fence', rect(2, 29, 10, 29.2));
  await structure('Tank', 'water_tank', rect(26, 10, 28, 12));
  await structure('Compost', 'compost_bin', rect(26, 20, 27, 21));
  await structure('Bench', 'seating', rect(20, 22, 22, 23));
  await structure('Patio', 'patio', rect(2, 12, 6, 16)); // default height 0
  await structure('Path', 'path', rect(8, 2, 9, 10)); // default height 0
  await structure('Raised patio', 'patio', rect(2, 18, 6, 22), 0.3);
  await structure('Raised path', 'path', rect(12, 2, 20, 3), 0.3);

  await call('add_bed', { design_id: id, name: 'Herb bed', polygon: rect(2, 2, 6, 6), surface: 'mulch' });
  await call('add_bed', { design_id: id, name: 'Gravel bed', polygon: rect(20, 12, 24, 16), surface: 'gravel' });
  const stored = await loadDesign(id);
  const herb = stored.beds.find((b) => b.name === 'Herb bed')!.id;
  const gravel = stored.beds.find((b) => b.name === 'Gravel bed')!.id;
  await call('place_plant', { design_id: id, bed_id: herb, plant_id: 'basil', position: [3, 3] });
  await call('place_plant', { design_id: id, bed_id: herb, plant_id: 'rosemary', position: [5, 5] });
  await call('place_plant', { design_id: id, bed_id: gravel, plant_id: 'meyer_lemon', position: [22, 14] });
  return id;
}

/** A bed under a netted enclosure plus a house, to cover transmission and open-sky fields. */
async function buildEnclosureDesign(): Promise<string> {
  const created = await call('create_design', {
    name: 'Golden enclosure',
    postcode: '4000',
    lot_boundary: rect(0, 0, 20, 20),
    northAngle: 90,
  });
  const id: string = created.structuredContent!.id;
  await call('add_structure', { design_id: id, name: 'House', type: 'house', polygon: rect(10, 10, 14, 14) });
  await call('add_bed', { design_id: id, name: 'Net bed', polygon: rect(2, 2, 6, 6), surface: 'mulch' });
  await call('add_structure', { design_id: id, name: 'Net', type: 'netted_enclosure', polygon: rect(1, 1, 7, 7) });
  const bedId = (await loadDesign(id)).beds[0]!.id;
  await call('place_plant', { design_id: id, bed_id: bedId, plant_id: 'basil', position: [3, 3] });
  await call('place_plant', { design_id: id, bed_id: bedId, plant_id: 'cherry_tomato', position: [4.5, 4.5] });
  return id;
}

/** The six existing check_design fields, in a fixed order. */
function sixFields(design: Awaited<ReturnType<typeof loadDesign>>) {
  const r = checkDesign(design, catalogue, GOLDEN_YEAR);
  return {
    beds: r.beds,
    warnings: r.warnings,
    unknownPlantIds: r.unknownPlantIds,
    plants: r.plants,
    location: r.location,
    winterShadows: r.winterShadows,
  };
}

describe('golden capture (unmodified code, write-once)', () => {
  it('writes each golden and the legacy fixture only if it does not exist', async () => {
    await mkdir(GOLDEN_DIR, { recursive: true });

    if (!existsSync(GOLDEN_FILES.fixture)) {
      await writeFile(GOLDEN_FILES.fixture, `${JSON.stringify(LEGACY_DESIGN, null, 2)}\n`, { flag: 'wx' });
    }
    if (!existsSync(GOLDEN_FILES.all)) {
      const design = await loadDesign(await buildExistingTypesDesign());
      await writeFile(GOLDEN_FILES.all, stable(sixFields(design)), { flag: 'wx' });
    }
    if (!existsSync(GOLDEN_FILES.enclosure)) {
      const design = await loadDesign(await buildEnclosureDesign());
      await writeFile(GOLDEN_FILES.enclosure, stable(sixFields(design)), { flag: 'wx' });
    }
    if (!existsSync(GOLDEN_FILES.legacy)) {
      await writeFile(GOLDEN_FILES.legacy, stable(sixFields(LEGACY_DESIGN as never)), { flag: 'wx' });
    }

    for (const file of Object.values(GOLDEN_FILES)) expect(existsSync(file), file).toBe(true);
  });
});
