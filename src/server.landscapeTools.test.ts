/**
 * Tool-level tests for the landscape-elements tools, driven through the real SDK client over an
 * in-memory transport (same style as server.tools.test.ts). Written before the tools exist.
 *
 * **Validates: Requirements 1.5, 1.6, 4.2, 4.3, 7.1, 7.2, 8.1, 8.2, 8.12, 9.1 to 9.3, 10.1, 10.2,
 * 11.1, 11.2, 11.9, 19.5, 20.10**
 */
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ResourceListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const MISSING_ID = '8b1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a33';
const NO_ITEM = 'cc1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a77';
const SHED_ID = '9c1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a44';
const BED_ID = 'ad1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a55';

const square = (x: number, y: number, s: number) => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

const seed = {
  id: ID,
  name: 'Landscape',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: square(0, 0, 30),
  structures: [{ id: SHED_ID, name: 'Shed', type: 'shed', polygon: square(20, 20, 4) }],
  beds: [{ id: BED_ID, name: 'Herbs', polygon: square(1, 1, 5), surface: 'mulch' }],
  plantPlacements: [],
  hasPets: false,
} as unknown as Design;

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
  _meta?: Record<string, unknown>;
};

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;
let listChanged = 0;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-landscape-'));
  await writeFile(path.join(dir, `${ID}.json`), JSON.stringify(seed, null, 2));
  const store = new DesignStore(dir);
  await store.init();
  const server = createServer(store, loadCatalogue());
  const [ct, st] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0.0.0' });
  listChanged = 0;
  client.setNotificationHandler(ResourceListChangedNotificationSchema, () => {
    listChanged += 1;
  });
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

const settle = () => new Promise((r) => setTimeout(r, 10));
/** Notifications seen when the most recent call started. */
let notifiedBeforeLastCall = 0;
/** Calls a tool and waits for any list-changed notification it sends. */
const call = async (name: string, args: Record<string, unknown>): Promise<Res> => {
  notifiedBeforeLastCall = listChanged;
  const r = (await client.callTool({ name, arguments: args })) as Res;
  await settle();
  return r;
};
const text = (r: Res) => r.content?.[0]?.text ?? '';
const stored = () => readFile(path.join(dir, `${ID}.json`), 'utf8');

function ok(r: Res): any {
  expect(r.isError === undefined || r.isError === false, text(r)).toBe(true);
  expect(r.structuredContent).toBeDefined();
  return r.structuredContent;
}

/** Asserts an Error_Result, with optional code and message pattern, and that nothing changed. */
async function expectRejected(r: Res, before: string, pattern: RegExp, code?: string): Promise<void> {
  expect(r.isError).toBe(true);
  expect(r.structuredContent).toBeUndefined();
  expect(text(r)).toMatch(pattern);
  if (code !== undefined) expect(r._meta?.code).toBe(code);
  expect(await stored()).toBe(before);
  expect(listChanged - notifiedBeforeLastCall).toBe(0);
}

describe('landscape tools are listed', () => {
  const NEW_TOOLS = ['add_tree', 'add_area', 'add_window', 'set_louvres', 'set_bed_edging', 'set_keep'];

  it.each(NEW_TOOLS)('%s is listed with a description and an output schema', async (name) => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === name);
    expect(tool, `${name} is not registered`).toBeDefined();
    expect(tool!.description ?? '').not.toBe('');
    expect(tool!.outputSchema).toBeDefined();
  });

  const INPUTS: Record<string, string[]> = {
    add_tree: ['design_id', 'name', 'position', 'height', 'spread', 'kind', 'keep'],
    add_area: ['design_id', 'name', 'x', 'y', 'width', 'depth'],
    add_window: ['design_id', 'name', 'structure_id', 'position', 'facing'],
    set_louvres: ['design_id', 'structure_id', 'state'],
    set_bed_edging: ['design_id', 'bed_id', 'edging'],
    set_keep: ['design_id', 'item_id', 'keep'],
  };
  it.each(Object.entries(INPUTS))('%s lists its input fields', async (name, fields) => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === name);
    expect(tool, `${name} is not registered`).toBeDefined();
    const props = Object.keys((tool!.inputSchema as { properties: Record<string, unknown> }).properties);
    expect(props).toEqual(expect.arrayContaining(fields));
  });

  it('add_structure lists the new types, material, gate and keep', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'add_structure')!;
    const props = Object.keys((tool.inputSchema as { properties: Record<string, unknown> }).properties);
    expect(props).toEqual(expect.arrayContaining(['material', 'gate', 'keep']));
    const desc = `${tool.description} ${JSON.stringify(tool.inputSchema)}`;
    for (const t of ['pool', 'pool_fence', 'garage', 'deck', 'gazebo', 'louvred_roof', 'lawn']) {
      expect(desc, `type ${t}`).toContain(t);
    }
    expect(desc).toMatch(/material/);
    expect(desc).toMatch(/gate/);
    expect(desc).toMatch(/keep/);
  });

  it('place_plant lists keep', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'place_plant')!;
    const props = Object.keys((tool.inputSchema as { properties: Record<string, unknown> }).properties);
    expect(props).toContain('keep');
  });
});

describe('add_tree', () => {
  const tree = { design_id: ID, name: 'Mango', position: [15, 5], height: 8, spread: 5, kind: 'broadleaf' };

  it('stores the tree, returns the full design, persists and notifies once', async () => {
    const d = ok(await call('add_tree', { ...tree, keep: true }));
    expect(d.trees).toHaveLength(1);
    expect(d.trees[0]).toMatchObject({
      name: 'Mango',
      position: [15, 5],
      height: 8,
      spread: 5,
      kind: 'broadleaf',
      castsShade: true,
      keep: true,
    });
    expect(d.trees[0].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(await stored())).toEqual(d);
    await settle();
    expect(listChanged).toBe(1);
  });

  it('trees appear in the result of every tool that returns a design', async () => {
    ok(await call('add_tree', tree));
    const got = ok(await call('get_design', { design_id: ID }));
    expect(got.trees).toHaveLength(1);
    const bed = ok(await call('add_bed', { design_id: ID, name: 'Other', polygon: square(8, 1, 3), surface: 'mulch' }));
    expect(bed.trees).toHaveLength(1);
    const cleared = ok(await call('clear_plants', { design_id: ID }));
    expect(cleared.trees).toHaveLength(1);
    const pets = ok(await call('set_pets', { design_id: ID, has_pets: true }));
    expect(pets.trees).toHaveLength(1);
  });

  it('rejects bad kind, height, spread and position naming the field, leaving the store untouched', async () => {
    const before = await stored();
    await expectRejected(await call('add_tree', { ...tree, kind: 'oak' }), before, /kind/);
    await expectRejected(await call('add_tree', { ...tree, height: 41 }), before, /height/);
    await expectRejected(await call('add_tree', { ...tree, height: 0.4 }), before, /height/);
    await expectRejected(await call('add_tree', { ...tree, spread: 31 }), before, /spread/);
    await expectRejected(await call('add_tree', { ...tree, spread: 0.4 }), before, /spread/);
    await expectRejected(await call('add_tree', { ...tree, position: [1] }), before, /position/);
  });

  it('rejects a tree outside the lot, inside the shed, or with a duplicate name', async () => {
    const before = await stored();
    await expectRejected(await call('add_tree', { ...tree, position: [50, 5] }), before, /lot boundary/i);
    await expectRejected(await call('add_tree', { ...tree, position: [22, 22] }), before, /Shed/);
    ok(await call('add_tree', tree));
    listChanged = 0;
    const after = await stored();
    await expectRejected(await call('add_tree', { ...tree, position: [10, 10] }), after, /already used by a tree/);
  });

  it('returns design_not_found for an unknown design', async () => {
    const before = await stored();
    await expectRejected(await call('add_tree', { ...tree, design_id: MISSING_ID }), before, /NOT_FOUND/, 'design_not_found');
  });
});

describe('add_area', () => {
  const area = { design_id: ID, name: 'backyard', x: 0, y: 0, width: 15, depth: 15 };

  it('stores the area, persists and notifies', async () => {
    const d = ok(await call('add_area', area));
    expect(d.areas).toHaveLength(1);
    expect(d.areas[0]).toMatchObject({ name: 'backyard', x: 0, y: 0, width: 15, depth: 15 });
    expect(JSON.parse(await stored())).toEqual(d);
    await settle();
    expect(listChanged).toBe(1);
  });

  it('rejects bad name, width and depth, an area outside the lot, and a duplicate name', async () => {
    const before = await stored();
    await expectRejected(await call('add_area', { ...area, name: '' }), before, /name/);
    await expectRejected(await call('add_area', { ...area, name: 'x'.repeat(51) }), before, /name/);
    await expectRejected(await call('add_area', { ...area, width: 0 }), before, /width/);
    await expectRejected(await call('add_area', { ...area, depth: -1 }), before, /depth/);
    await expectRejected(await call('add_area', { ...area, x: 20 }), before, /lot boundary/i);
    ok(await call('add_area', area));
    listChanged = 0;
    const after = await stored();
    await expectRejected(await call('add_area', area), after, /already used by an area/);
  });
});

describe('add_window', () => {
  const HOUSE = { design_id: ID, name: 'House', type: 'house', polygon: square(10, 2, 8) };

  async function withHouse(): Promise<string> {
    const d = ok(await call('add_structure', HOUSE));
    listChanged = 0;
    return d.structures.find((s: { name: string }) => s.name === 'House').id as string;
  }

  it('stores a window on a house wall and returns it in the design', async () => {
    const houseId = await withHouse();
    const d = ok(
      await call('add_window', { design_id: ID, name: 'Bedroom', structure_id: houseId, position: [10, 5], facing: 'west' }),
    );
    expect(d.windows).toHaveLength(1);
    expect(d.windows[0]).toMatchObject({ name: 'Bedroom', structureId: houseId, position: [10, 5], facing: 'west' });
    expect(JSON.parse(await stored())).toEqual(d);
    await settle();
    expect(listChanged).toBe(1);
  });

  it('rejects a non-house, an off-wall point, a bad facing and a duplicate name', async () => {
    const houseId = await withHouse();
    const before = await stored();
    const w = { design_id: ID, name: 'Bedroom', structure_id: houseId, position: [10, 5], facing: 'west' };
    await expectRejected(await call('add_window', { ...w, structure_id: SHED_ID, position: [20, 22] }), before, /house/i);
    await expectRejected(await call('add_window', { ...w, position: [14, 5] }), before, /wall/i);
    await expectRejected(await call('add_window', { ...w, facing: 'up' }), before, /facing/);
    ok(await call('add_window', w));
    listChanged = 0;
    const after = await stored();
    await expectRejected(await call('add_window', { ...w, position: [10, 6] }), after, /already used by a window/);
  });

  it('removing the house removes its windows', async () => {
    const houseId = await withHouse();
    ok(await call('add_window', { design_id: ID, name: 'Bedroom', structure_id: houseId, position: [10, 5], facing: 'west' }));
    const d = ok(await call('remove_item', { design_id: ID, item_id: houseId }));
    expect(d.windows ?? []).toEqual([]);
  });
});

describe('set_louvres', () => {
  const ROOF = { design_id: ID, name: 'Roof', type: 'louvred_roof', polygon: square(5, 15, 4) };

  async function withRoof(): Promise<string> {
    const d = ok(await call('add_structure', ROOF));
    listChanged = 0;
    return d.structures.find((s: { name: string }) => s.name === 'Roof').id as string;
  }

  it('a new louvred roof starts open; set_louvres closes it, persists and notifies', async () => {
    const d0 = ok(await call('add_structure', ROOF));
    expect(d0.structures.find((s: { name: string }) => s.name === 'Roof').louvreState).toBe('open');
    listChanged = 0;
    const id = d0.structures.find((s: { name: string }) => s.name === 'Roof').id;
    const d = ok(await call('set_louvres', { design_id: ID, structure_id: id, state: 'closed' }));
    expect(d.structures.find((s: { id: string }) => s.id === id).louvreState).toBe('closed');
    expect(JSON.parse(await stored())).toEqual(d);
    await settle();
    expect(listChanged).toBe(1);
  });

  it('is idempotent: the same state returns the design unchanged', async () => {
    const id = await withRoof();
    const before = JSON.parse(await stored());
    const d = ok(await call('set_louvres', { design_id: ID, structure_id: id, state: 'open' }));
    expect(d).toEqual(before);
    expect(JSON.parse(await stored())).toEqual(before);
  });

  it('rejects a bad state, an unknown structure and a non-roof, with codes', async () => {
    const id = await withRoof();
    const before = await stored();
    await expectRejected(await call('set_louvres', { design_id: ID, structure_id: id, state: 'ajar' }), before, /state/);
    await expectRejected(
      await call('set_louvres', { design_id: ID, structure_id: NO_ITEM, state: 'closed' }),
      before,
      /./,
      'item_not_found',
    );
    await expectRejected(
      await call('set_louvres', { design_id: ID, structure_id: SHED_ID, state: 'closed' }),
      before,
      /Shed.*not a louvred roof/i,
      'not_a_louvred_roof',
    );
  });
});

describe('set_bed_edging', () => {
  it('stores the edging, persists and notifies, changing nothing else', async () => {
    const before = JSON.parse(await stored());
    const d = ok(await call('set_bed_edging', { design_id: ID, bed_id: BED_ID, edging: 'brick' }));
    expect(d.beds[0].edging).toBe('brick');
    expect({ ...d, beds: [{ ...d.beds[0], edging: undefined }] }).toEqual({
      ...before,
      beds: [{ ...before.beds[0], edging: undefined }],
    });
    expect(JSON.parse(await stored())).toEqual(d);
    await settle();
    expect(listChanged).toBe(1);
  });

  it('is idempotent', async () => {
    ok(await call('set_bed_edging', { design_id: ID, bed_id: BED_ID, edging: 'steel' }));
    const before = JSON.parse(await stored());
    const d = ok(await call('set_bed_edging', { design_id: ID, bed_id: BED_ID, edging: 'steel' }));
    expect(d).toEqual(before);
  });

  it('rejects a bad edging and an unknown bed with bed_not_found', async () => {
    const before = await stored();
    await expectRejected(await call('set_bed_edging', { design_id: ID, bed_id: BED_ID, edging: 'glass' }), before, /edging/);
    await expectRejected(
      await call('set_bed_edging', { design_id: ID, bed_id: NO_ITEM, edging: 'brick' }),
      before,
      /./,
      'bed_not_found',
    );
  });
});

describe('keep flag', () => {
  async function withKeptPlant(): Promise<{ plantId: string }> {
    const d = ok(
      await call('place_plant', { design_id: ID, bed_id: BED_ID, plant_id: 'basil', position: [3, 3], keep: true }),
    );
    expect(d.plantPlacements[0].keep).toBe(true);
    listChanged = 0;
    return { plantId: d.plantPlacements[0].id as string };
  }

  it('place_plant and add_structure accept keep', async () => {
    const { plantId } = await withKeptPlant();
    expect(plantId).toBeTruthy();
    const d = ok(
      await call('add_structure', { design_id: ID, name: 'Old tank', type: 'water_tank', polygon: square(12, 12, 2), keep: true }),
    );
    expect(d.structures.find((s: { name: string }) => s.name === 'Old tank').keep).toBe(true);
  });

  it('set_keep sets the flag on a structure, persists and notifies; it is idempotent', async () => {
    const d = ok(await call('set_keep', { design_id: ID, item_id: SHED_ID, keep: true }));
    expect(d.structures[0].keep).toBe(true);
    expect(JSON.parse(await stored())).toEqual(d);
    await settle();
    expect(listChanged).toBe(1);
    const again = ok(await call('set_keep', { design_id: ID, item_id: SHED_ID, keep: true }));
    expect(again).toEqual(d);
  });

  it('set_keep works on beds, trees and plants, and rejects unknown ids and non-booleans', async () => {
    const { plantId } = await withKeptPlant();
    const t = ok(await call('add_tree', { design_id: ID, name: 'Mango', position: [15, 5], height: 8, spread: 5, kind: 'broadleaf' }));
    const treeId = t.trees[0].id as string;
    expect(ok(await call('set_keep', { design_id: ID, item_id: BED_ID, keep: true })).beds[0].keep).toBe(true);
    expect(ok(await call('set_keep', { design_id: ID, item_id: treeId, keep: true })).trees[0].keep).toBe(true);
    const clearedItem = ok(await call('set_keep', { design_id: ID, item_id: plantId, keep: false })).plantPlacements[0];
    expect(Object.prototype.hasOwnProperty.call(clearedItem, 'keep')).toBe(false);
    listChanged = 0;
    const before = await stored();
    await expectRejected(await call('set_keep', { design_id: ID, item_id: NO_ITEM, keep: true }), before, /./, 'item_not_found');
    await expectRejected(await call('set_keep', { design_id: ID, item_id: SHED_ID, keep: 'yes' }), before, /keep/);
  });

  it('remove_item refuses a kept structure with item_kept and leaves the store unchanged', async () => {
    ok(await call('set_keep', { design_id: ID, item_id: SHED_ID, keep: true }));
    listChanged = 0;
    const before = await stored();
    await expectRejected(
      await call('remove_item', { design_id: ID, item_id: SHED_ID }),
      before,
      /Shed.*set_keep/,
      'item_kept',
    );
  });

  it('remove_item refuses a bed that holds a kept plant, naming the plant placement', async () => {
    const { plantId } = await withKeptPlant();
    const before = await stored();
    const r = await call('remove_item', { design_id: ID, item_id: BED_ID });
    await expectRejected(r, before, /./, 'item_kept');
    // Requirement 9.7: the message names the kept plant placement (by its id).
    expect(text(r)).toContain(plantId);
  });

  it('clear_plants removes unkept plants and keeps kept ones', async () => {
    const { plantId } = await withKeptPlant();
    ok(await call('place_plant', { design_id: ID, bed_id: BED_ID, plant_id: 'basil', position: [5, 5] }));
    const d = ok(await call('clear_plants', { design_id: ID }));
    expect(d.plantPlacements.map((p: { id: string }) => p.id)).toEqual([plantId]);
  });
});

describe('check_design additions', () => {
  it('returns siteWarnings and keptItems; empty for a design without new items', async () => {
    const r = ok(await call('check_design', { design_id: ID }));
    expect(r.siteWarnings).toEqual([]);
    expect(r.keptItems).toEqual([]);
  });

  it('lists kept items with id, name and kind', async () => {
    ok(await call('set_keep', { design_id: ID, item_id: SHED_ID, keep: true }));
    ok(await call('set_keep', { design_id: ID, item_id: BED_ID, keep: true }));
    const r = ok(await call('check_design', { design_id: ID }));
    expect(r.keptItems).toEqual(
      expect.arrayContaining([
        { id: SHED_ID, name: 'Shed', kind: 'structure' },
        { id: BED_ID, name: 'Herbs', kind: 'bed' },
      ]),
    );
    expect(r.keptItems).toHaveLength(2);
  });

  it('reports a pool_barrier site warning for a pool with no fence', async () => {
    ok(await call('add_structure', { design_id: ID, name: 'Pool', type: 'pool', polygon: [[10, 10], [16, 10], [16, 14], [10, 14]] }));
    const r = ok(await call('check_design', { design_id: ID }));
    expect(r.siteWarnings).toHaveLength(1);
    expect(r.siteWarnings[0]).toMatchObject({ kind: 'pool_barrier', itemType: 'structure' });
    expect(r.siteWarnings[0].message.length).toBeLessThanOrEqual(200);
  });

  it('adds the area name to a bed whose centroid is inside an area', async () => {
    ok(await call('add_area', { design_id: ID, name: 'backyard', x: 0, y: 0, width: 10, depth: 10 }));
    const r = ok(await call('check_design', { design_id: ID }));
    expect(r.beds[0].area).toBe('backyard');
  });

  it('omits area for a bed outside every area', async () => {
    ok(await call('add_area', { design_id: ID, name: 'far', x: 15, y: 15, width: 5, depth: 5 }));
    const r = ok(await call('check_design', { design_id: ID }));
    expect(r.beds[0]).not.toHaveProperty('area');
  });
});
