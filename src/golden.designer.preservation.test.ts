/**
 * Preservation tests (designer task 1.2). They READ the goldens in src/golden/
 * (captured once by golden.designer.capture.test.ts) and never write them.
 * The same builder, id normalisation and fixed year are used as at capture time.
 *
 * Feature: designer, task 1.2.
 * **Validates: Requirements 1.8, 4.15, 5.6, 9.1, 9.2, 9.3, 9.8**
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
import { JsonPlantCatalogue, loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { DesignSchema } from './schema.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

const GOLDEN_YEAR = 2025;
const GOLDEN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'golden');
const readGolden = (name: string) => JSON.parse(readFileSync(path.join(GOLDEN_DIR, name), 'utf8'));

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

/** Same normalisation as the capture test: ids become id-N in order of first appearance. */
function normalise(value: unknown): any {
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
// The goldens were captured against the original 37-plant catalogue. Task 7.3 merged 14 more
// plants, which legitimately changes bed-only suggest_plants results. To keep the preserved
// behaviour asserted exactly (and the goldens untouched), the tests run against the catalogue
// filtered to the 37 ids that existed before the merge: every id not in the two docs files.
const readIds = (rel: string): string[] =>
  (JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8')) as Array<{ id: string }>).map((p) => p.id);
const MERGED_IDS = new Set([
  ...readIds('../docs/new-plants.json'),
  ...readIds('../docs/new-plants-low-maintenance.json'),
]);
const fullCatalogue = loadCatalogue();
const catalogue = new JsonPlantCatalogue(fullCatalogue.searchPlants({}).filter((p) => !MERGED_IDS.has(p.id)));

// designer-fit task 3.3: bed-only comparison catalogue, a LITERAL list of the 37 plant ids the
// goldens were captured on (the 51 minus the 14 merged plants), so catalogue order and later
// additions cannot change what is compared.
const GOLDEN_37_IDS = [
  'basil', 'rosemary', 'lemongrass', 'vietnamese_mint', 'chives', 'oregano', 'cherry_tomato', 'chilli',
  'eggplant', 'sweet_potato', 'silverbeet', 'meyer_lemon', 'passionfruit', 'pawpaw', 'pineapple',
  'dwarf_banana', 'frangipani', 'hibiscus', 'society_garlic', 'lavender', 'lilly_pilly', 'grevillea',
  'bottlebrush', 'kangaroo_paw', 'finger_lime', 'gardenia', 'azalea', 'camellia', 'plumbago', 'dichondra',
  'native_violet', 'pigface', 'scaevola', 'birds_nest_fern', 'boston_fern', 'cast_iron_plant', 'clivia',
];
const golden37 = new Set(GOLDEN_37_IDS);
const suggestCatalogue = new JsonPlantCatalogue(
  fullCatalogue.searchPlants({}).filter((p) => golden37.has(p.id)),
);

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-preserve-designer-'));
  store = new DesignStore(dir);
  await store.init();
  await connect(catalogue);
});

async function connect(cat: JsonPlantCatalogue) {
  const server = createServer(store, cat);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  closeAll = async () => {
    await client.close();
    await server.close();
  };
}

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

// Mirrors golden.designer.capture.test.ts exactly (same inputs, same order).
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

/** Removes the new `fits` field from each suggestion; everything else is compared strictly. */
const stripFits = (list: unknown): unknown[] =>
  ((list ?? []) as Array<Record<string, unknown>>).map(({ fits: _fits, ...rest }) => rest);

describe('designer goldens (current behaviour preserved)', () => {
  it('check_design output equals the golden, field by field and in order', async () => {
    const design = await loadDesign(await buildDesign());
    const golden = readGolden('designer.check.golden.json');
    const actual = normalise(checkDesign(design, catalogue, GOLDEN_YEAR));
    // checkDesign orders warnings and siteWarnings by random UUIDs (placementId, itemId), so
    // their order differs between runs. Compare them in a canonical order of the normalised
    // ids; every other field is compared exactly and in order.
    // The id-N numbering depends on first appearance, which depends on that random order, so for
    // these two lists the id-N tokens are masked before sorting; all other content is compared.
    const mask = (v: unknown) => JSON.stringify(v).replace(/id-\d+/g, 'id-*');
    const canon = (list: unknown[]) => list.map(mask).sort();
    // plan-3d-view added structureHeights, sceneSun and windowViews; any other new key still fails.
    expect(Object.keys(actual).sort()).toEqual(
      [...Object.keys(golden), 'structureHeights', 'sceneSun', 'windowViews'].sort(),
    );
    for (const k of Object.keys(golden)) {
      if (k === 'warnings' || k === 'siteWarnings') {
        expect(canon(actual[k]), `field ${k}`).toEqual(canon(golden[k]));
      } else if (k === 'plants') {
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
  });

  it('bed-only suggest_plants equals the golden (same plants, same order, limits are prefixes)', async () => {
    const id = await buildDesign();
    const design = await loadDesign(id);
    const golden = readGolden('designer.suggest.golden.json');
    // Compare against the literal 37 golden plants (see GOLDEN_37_IDS).
    await closeAll();
    await connect(suggestCatalogue);

    const actual: Record<string, unknown> = {};
    for (const bed of design.beds) {
      const r = await call('suggest_plants', { design_id: id, bed_id: bed.id });
      const suggestions = stripFits(r.structuredContent!.suggestions);
      actual[bed.name] = {
        suggestions,
        limits: {
          '1': suggestions.slice(0, 1),
          '3': suggestions.slice(0, 3),
          '5': suggestions.slice(0, 5),
          '10': suggestions.slice(0, 10),
        },
      };
    }
    const petSafe = await call('suggest_plants', { design_id: id, bed_id: design.beds[0]!.id, pet_safe: true });
    actual['Open bed (pet_safe)'] = { suggestions: stripFits(petSafe.structuredContent!.suggestions) };

    const norm = normalise(actual);
    expect(Object.keys(norm)).toEqual(Object.keys(golden));
    for (const k of Object.keys(golden)) expect(norm[k], `bed ${k}`).toEqual(golden[k]);
  });

  it('list_designs summary equals the golden and has no draftOf', async () => {
    await buildDesign();
    const r = await call('list_designs', {});
    const actual = normalise(r.structuredContent);
    expect(actual).toEqual(readGolden('designer.list.golden.json'));
    for (const d of actual.designs) expect(d).not.toHaveProperty('draftOf');
  });
});

describe('a Design saved before this feature (no brief, no draftOf)', () => {
  it('loads through DesignSchema and round-trips unchanged', () => {
    const fixture = readGolden('legacy-design.fixture.json');
    expect(fixture).not.toHaveProperty('brief');
    expect(fixture).not.toHaveProperty('draftOf');
    const parsed = DesignSchema.safeParse(fixture);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(JSON.parse(JSON.stringify(parsed.data))).toEqual(fixture);
      expect(parsed.data).not.toHaveProperty('brief');
      expect(parsed.data).not.toHaveProperty('draftOf');
    }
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
    expect(raw).not.toHaveProperty('brief');
    expect(raw).not.toHaveProperty('draftOf');
  });
});
