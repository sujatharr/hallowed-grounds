/**
 * Preservation tests (task 1.2). They READ the goldens in src/golden/ and never
 * write or regenerate them. Goldens use normalised ids (id-1, id-2, ... in order
 * of first appearance) and a fixed year of 2025, so the same normalisation and
 * year are applied here before comparing.
 *
 * Feature: landscape-elements, task 1.2.
 * **Validates: Requirements 1.3, 12.13, 13.2a, 19.1, 19.2, 19.4, 20.2, 20.3**
 */
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import { addStructure } from './operations.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { DesignSchema } from './schema.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import { DEFAULT_HEIGHTS, defaultHeightFor, resolveHeight } from './structureHeight.js';
import type { Design, Point, StructureType } from './types.js';

const GOLDEN_YEAR = 2025;
const GOLDEN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'golden');
const goldenPath = (name: string) => path.join(GOLDEN_DIR, name);
const readGolden = (name: string) => JSON.parse(readFileSync(goldenPath(name), 'utf8'));

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
};

const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g;

/** Same normalisation as the capture test: ids become id-N in order of first appearance. */
function normalise(value: unknown): unknown {
  const seen = new Map<string, string>();
  const json = JSON.stringify(value, null, 2).replace(UUID, (m) => {
    if (!seen.has(m)) seen.set(m, `id-${seen.size + 1}`);
    return seen.get(m)!;
  });
  return JSON.parse(json);
}

let dir: string;
let client: Client;
let store: DesignStore;
let closeAll: () => Promise<void>;
const catalogue = loadCatalogue();

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-preserve-'));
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

async function loadDesign(id: string): Promise<Design> {
  const loaded = await store.load(id);
  if (loaded.status !== 'ok') throw new Error(`could not load design ${id}`);
  return loaded.design;
}

// Builders mirror golden.capture.test.ts exactly (same inputs, same order).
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
  await structure('Patio', 'patio', rect(2, 12, 6, 16));
  await structure('Path', 'path', rect(8, 2, 9, 10));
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

const SIX = ['beds', 'warnings', 'unknownPlantIds', 'plants', 'location', 'winterShadows'] as const;

function actualSix(design: Design): Record<string, unknown> {
  const r = checkDesign(design, catalogue, GOLDEN_YEAR) as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of SIX) out[k] = r[k];
  // checkDesign orders warnings by placementId (a random UUID), so ties flip between runs.
  // Canonicalise by stable keys BEFORE ids are renamed to id-N. No field is dropped or loosened.
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
  out.warnings = [...(r.warnings as Array<Record<string, string>>)].sort(
    (a, b) =>
      cmp(String(a.plantId), String(b.plantId)) ||
      cmp(String(a.kind), String(b.kind)) ||
      cmp(String(a.message), String(b.message)),
  );
  return normalise(out) as Record<string, unknown>;
}

function expectSixMatch(actual: Record<string, unknown>, golden: Record<string, unknown>) {
  expect(Object.keys(golden).sort()).toEqual([...SIX].sort());
  for (const k of SIX) {
    if (k === 'plants') {
      // plan-3d-view adds matureSpread / matureHeight to each plants entry. Strip only those,
      // compare the rest to the golden, and check the two values against the catalogue.
      const stripped: Record<string, unknown> = {};
      for (const [plantId, entry] of Object.entries(actual.plants as Record<string, any>)) {
        const { matureSpread, matureHeight, ...rest } = entry;
        stripped[plantId] = rest;
        expect(matureSpread, `matureSpread of ${plantId}`).toEqual(catalogue.getPlant(plantId)?.matureSpread);
        expect(matureHeight, `matureHeight of ${plantId}`).toEqual(catalogue.getPlant(plantId)?.matureHeight);
      }
      expect(stripped, `field ${k}`).toEqual(golden[k]);
    } else {
      expect(actual[k], `field ${k}`).toEqual(golden[k]);
    }
  }
}

describe('check_design goldens (six existing fields)', () => {
  it('existing-types design matches its golden field by field', async () => {
    const design = await loadDesign(await buildExistingTypesDesign());
    expectSixMatch(actualSix(design), readGolden('existing-types.check.golden.json'));
  });

  it('enclosure design matches its golden field by field', async () => {
    const design = await loadDesign(await buildEnclosureDesign());
    expectSixMatch(actualSix(design), readGolden('enclosure.check.golden.json'));
  });

  it('legacy fixture matches its golden field by field', () => {
    const fixture = readGolden('legacy-design.fixture.json');
    const parsed = DesignSchema.parse(fixture) as Design;
    expectSixMatch(actualSix(parsed), readGolden('legacy.check.golden.json'));
  });

  it('zero-height patio and path give empty winter shadows, raised ones give polygons', async () => {
    const design = await loadDesign(await buildExistingTypesDesign());
    // The golden equality above already pins the values; this states the intent by name.
    const shadows = checkDesign(design, catalogue, GOLDEN_YEAR).winterShadows as Array<{
      structureId: string;
      polygon: unknown[];
    }>;
    const shadowFor = (name: string) => {
      const id = design.structures.find((s) => s.name === name)!.id;
      return shadows.find((w) => w.structureId === id);
    };
    for (const flat of ['Patio', 'Path']) {
      const w = shadowFor(flat);
      if (w) expect(w.polygon).toEqual([]);
    }
    for (const raised of ['Raised patio', 'Raised path']) {
      expect(shadowFor(raised)?.polygon.length).toBeGreaterThan(2);
    }
  });
});

describe('legacy design fixture', () => {
  it('loads through DesignSchema and round-trips unchanged', () => {
    const fixture = readGolden('legacy-design.fixture.json');
    const parsed = DesignSchema.safeParse(fixture);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(JSON.parse(JSON.stringify(parsed.data))).toEqual(fixture);
  });

  it('loads through the store, saves again and adds no new key', async () => {
    const fixture = readGolden('legacy-design.fixture.json');
    await writeFile(path.join(dir, `${fixture.id}.json`), JSON.stringify(fixture, null, 2), 'utf8');
    const loaded = await store.load(fixture.id);
    expect(loaded.status).toBe('ok');
    if (loaded.status !== 'ok') return;
    expect((await store.save(loaded.design)).status).toBe('ok');
    const raw = JSON.parse(await readFile(path.join(dir, `${fixture.id}.json`), 'utf8'));
    expect(raw).toEqual(fixture);
    for (const key of ['trees', 'areas', 'windows']) expect(raw).not.toHaveProperty(key);
    for (const s of raw.structures) {
      for (const key of ['material', 'gate', 'louvreState', 'keep']) expect(s).not.toHaveProperty(key);
    }
    for (const b of raw.beds) for (const key of ['edging', 'keep']) expect(b).not.toHaveProperty(key);
    for (const p of raw.plantPlacements) expect(p).not.toHaveProperty('keep');
  });
});

const EXISTING_TYPES: StructureType[] = [
  'house', 'shed', 'fence', 'glasshouse', 'shade_house', 'netted_enclosure',
  'water_tank', 'compost_bin', 'seating', 'patio', 'path',
];
const ENCLOSURES = new Set<string>(['glasshouse', 'shade_house', 'netted_enclosure']);

describe('existing structure types keep their heights', () => {
  it('DEFAULT_HEIGHTS has the original eleven entries unchanged', () => {
    const expected = {
      house: 5, shed: 2.5, fence: 1.8, glasshouse: 2.5, shade_house: 2.5,
      netted_enclosure: 2, water_tank: 2, compost_bin: 1, seating: 0.5, patio: 0, path: 0,
    };
    for (const [type, h] of Object.entries(expected)) {
      expect((DEFAULT_HEIGHTS as Record<string, number>)[type], type).toBe(h);
      expect(defaultHeightFor(type as StructureType)).toBe(h);
      expect(resolveHeight({ type })).toBe(h);
    }
    expect(resolveHeight({ type: 'unknown_thing' })).toBe(0);
    expect(resolveHeight({ type: 'house', height: 3 })).toBe(3);
  });
});

describe('existing structure types keep their placement accept/reject behaviour', () => {
  const base: Design = {
    id: 'base',
    name: 'Base',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 30, 30),
    structures: [
      { id: 's-house', name: 'House', type: 'house', polygon: rect(12, 12, 18, 18), height: 5 },
      { id: 's-net', name: 'Net', type: 'netted_enclosure', polygon: rect(22, 22, 28, 28), height: 2 },
    ],
    beds: [{ id: 'b1', name: 'Bed', polygon: rect(2, 2, 6, 6), surface: 'mulch' }],
    plantPlacements: [],
    hasPets: false,
  } as Design;

  const add = (type: StructureType, polygon: Point[], name = 'New') =>
    addStructure(base, { name, type, polygon }, 'new-id');

  for (const type of EXISTING_TYPES) {
    const isEnclosure = ENCLOSURES.has(type);
    const isPath = type === 'path';

    it(`${type}: accepted in free space with its default height`, () => {
      const r = add(type, rect(8, 20, 10, 21));
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.design.structures.at(-1)!.height).toBe(DEFAULT_HEIGHTS[type]);
    });

    it(`${type}: rejected outside the lot`, () => {
      const r = add(type, rect(28, 2, 32, 4));
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.kind).toBe('outside_lot');
    });

    it(`${type}: rejected on a duplicate name`, () => {
      const r = add(type, rect(8, 20, 10, 21), 'House');
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.kind).toBe('duplicate_name');
    });

    it(`${type}: bed overlap behaviour`, () => {
      const r = add(type, rect(4, 4, 8, 8));
      if (isPath) {
        expect(r.ok).toBe(true);
      } else if (isEnclosure) {
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.kind).toBe('bed_partial_cover');
      } else {
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.kind).toBe('bed_overlap');
      }
    });

    it(`${type}: house overlap behaviour`, () => {
      const r = add(type, rect(16, 16, 20, 20));
      if (isPath) {
        expect(r.ok).toBe(true);
      } else {
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.kind).toBe('structure_overlap');
      }
    });

    it(`${type}: enclosure overlap behaviour`, () => {
      const r = add(type, rect(26, 26, 29, 29));
      if (isPath) {
        expect(r.ok).toBe(true);
      } else {
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.kind).toBe('structure_overlap');
      }
    });
  }

  it('an enclosure that fully covers a bed is accepted', () => {
    const r = add('netted_enclosure', rect(1, 1, 7, 7));
    expect(r.ok).toBe(true);
  });
});
