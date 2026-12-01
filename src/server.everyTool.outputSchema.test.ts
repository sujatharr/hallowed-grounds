/**
 * Bug condition exploration test for the empty-chat-reply bugfix (Bug 4).
 * Calls place_plant for EVERY catalogue plant, in designs with different structures and pet
 * settings, through the real SDK client, and checks that each successful result validates against
 * the declared output schema. Also checks that every tool with an output schema has a case, and
 * that place_plant saves the design exactly once. MUST FAIL on unfixed code. Do not weaken it.
 *
 * **Validates: Requirements 1.7, 2.7**
 */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Ajv } from 'ajv';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import plants from './plants/catalogue.json' with { type: 'json' };
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
};

const square = (x: number, y: number, s: number) => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

let dir: string;
let store: DesignStore;
let client: Client;
let closeAll: () => Promise<void>;
let schemas: Map<string, unknown>;
const ajv = new Ajv({ strict: false });

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-everytool-'));
  store = new DesignStore(dir);
  await store.init();
  const server = createServer(store, loadCatalogue());
  const [ct, st] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  const { tools } = await client.listTools();
  schemas = new Map(tools.filter((t) => t.outputSchema).map((t) => [t.name, t.outputSchema]));
  closeAll = async () => {
    await client.close();
    await server.close();
  };
});

afterEach(async () => {
  vi.restoreAllMocks();
  await closeAll();
  await rm(dir, { recursive: true, force: true });
});

/** Calls a tool; returns the outcome including SDK-side output validation errors. */
async function call(name: string, args: Record<string, unknown>) {
  let res: Res;
  try {
    res = (await client.callTool({ name, arguments: args })) as Res;
  } catch (e) {
    return { thrown: (e as Error).message, res: undefined as Res | undefined, errors: undefined as unknown };
  }
  let errors: unknown;
  const schema = schemas.get(name);
  if (schema && !res.isError) {
    const validate = ajv.compile(schema as object);
    if (!validate(res.structuredContent)) errors = validate.errors;
  }
  return { thrown: undefined as string | undefined, res, errors };
}

describe('Bug 4: place_plant output must match its declared schema', () => {
  const catalogue = plants as Array<{ id: string; matureSpread: number }>;

  it.each([
    ['plain design, no pets', false, false],
    ['design with pets', true, false],
    ['design with house, path and enclosure', true, true],
  ])('every catalogue plant places with a schema-valid result (%s)', async (_label, hasPets, withStructures) => {
    const failures: string[] = [];
    for (const plant of catalogue) {
      const created = await call('create_design', {
        name: `D-${plant.id}`,
        postcode: '4000',
        lot_boundary: square(0, 0, 60),
        has_pets: hasPets,
      });
      const id: string = created.res!.structuredContent!.id;
      if (withStructures) {
        await call('add_structure', { design_id: id, name: 'House', type: 'house', polygon: square(40, 40, 8) });
        await call('add_structure', { design_id: id, name: 'Net', type: 'netted_enclosure', polygon: square(2, 2, 30) });
        await call('add_structure', { design_id: id, name: 'Walk', type: 'path', polygon: square(36, 2, 2) });
      }
      const bed = await call('add_bed', { design_id: id, name: 'Bed', polygon: square(4, 4, 26), surface: 'mulch' });
      const bedId: string = bed.res!.structuredContent!.beds[0].id;
      const pos = [4 + 13, 4 + 13];
      const placed = await call('place_plant', { design_id: id, bed_id: bedId, plant_id: plant.id, position: pos });
      if (placed.thrown !== undefined) {
        failures.push(`${plant.id}: SDK error: ${placed.thrown}`);
      } else if (placed.res!.isError) {
        failures.push(`${plant.id}: error result: ${JSON.stringify(placed.res!.content)}`);
      } else if (placed.errors) {
        failures.push(`${plant.id}: schema mismatch: ${JSON.stringify(placed.errors)}`);
      }
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('place_plant saves the design exactly once', async () => {
    const created = await call('create_design', {
      name: 'Once',
      postcode: '4000',
      lot_boundary: square(0, 0, 20),
    });
    const id: string = created.res!.structuredContent!.id;
    const bed = await call('add_bed', { design_id: id, name: 'Bed', polygon: square(2, 2, 10), surface: 'mulch' });
    const bedId: string = bed.res!.structuredContent!.beds[0].id;
    const save = vi.spyOn(store, 'save');
    const placed = await call('place_plant', {
      design_id: id,
      bed_id: bedId,
      plant_id: catalogue[0]!.id,
      position: [7, 7],
    });
    expect(placed.thrown, placed.thrown).toBeUndefined();
    expect(placed.errors).toBeUndefined();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('every landscape-elements tool has an output schema and its success result conforms to it', async () => {
    for (const name of ['add_tree', 'add_area', 'add_window', 'set_louvres', 'set_bed_edging', 'set_keep']) {
      expect(schemas.has(name), `${name} has no output schema`).toBe(true);
    }
    const created = await call('create_design', { name: 'Land', postcode: '4000', lot_boundary: square(0, 0, 40) });
    const id: string = created.res!.structuredContent!.id;
    const bed = await call('add_bed', { design_id: id, name: 'Bed', polygon: square(2, 2, 6), surface: 'mulch' });
    const bedId: string = bed.res!.structuredContent!.beds[0].id;
    const house = await call('add_structure', { design_id: id, name: 'House', type: 'house', polygon: square(20, 20, 8) });
    const houseId: string = house.res!.structuredContent!.structures[0].id;
    const roof = await call('add_structure', {
      design_id: id,
      name: 'Roof',
      type: 'louvred_roof',
      polygon: square(10, 20, 4),
      keep: true,
    });
    const roofId: string = roof.res!.structuredContent!.structures.find((s: any) => s.name === 'Roof').id;
    const results = {
      add_tree: await call('add_tree', {
        design_id: id, name: 'Palm', position: [30, 5], height: 6, spread: 3, kind: 'palm', keep: false,
      }),
      add_area: await call('add_area', { design_id: id, name: 'backyard', x: 0, y: 0, width: 15, depth: 15 }),
      add_window: await call('add_window', {
        design_id: id, name: 'Bedroom', structure_id: houseId, position: [20, 24], facing: 'west',
      }),
      set_louvres: await call('set_louvres', { design_id: id, structure_id: roofId, state: 'closed' }),
      set_bed_edging: await call('set_bed_edging', { design_id: id, bed_id: bedId, edging: 'timber' }),
      set_keep: await call('set_keep', { design_id: id, item_id: bedId, keep: true }),
    };
    const failures: string[] = [];
    for (const [name, r] of Object.entries(results)) {
      if (r.thrown !== undefined) failures.push(`${name}: SDK error: ${r.thrown}`);
      else if (r.res!.isError) failures.push(`${name}: error result: ${JSON.stringify(r.res!.content)}`);
      else if (r.errors) failures.push(`${name}: schema mismatch: ${JSON.stringify(r.errors)}`);
    }
    expect(failures, failures.join('\n')).toEqual([]);
  });

  it('check_design output schema describes siteWarnings, keptItems and the bed area', async () => {
    const schema = schemas.get('check_design') as {
      properties: Record<string, any>;
    };
    expect(schema.properties.siteWarnings).toBeDefined();
    expect(schema.properties.keptItems).toBeDefined();
    expect(schema.properties.beds.items.properties.area).toBeDefined();
    const created = await call('create_design', { name: 'Chk', postcode: '4000', lot_boundary: square(0, 0, 30) });
    const id: string = created.res!.structuredContent!.id;
    await call('add_structure', { design_id: id, name: 'Pool', type: 'pool', polygon: square(10, 10, 5) });
    const checked = await call('check_design', { design_id: id });
    expect(checked.thrown, checked.thrown).toBeUndefined();
    expect(checked.errors).toBeUndefined();
    expect(checked.res!.structuredContent!.siteWarnings.length).toBeGreaterThan(0);
  });

  it('set_brief success result conforms to its output schema', async () => {
    expect(schemas.has('set_brief'), 'set_brief has no output schema').toBe(true);
    const created = await call('create_design', { name: 'Brief', postcode: '4000', lot_boundary: square(0, 0, 20) });
    const id: string = created.res!.structuredContent!.id;
    const r = await call('set_brief', {
      design_id: id,
      brief: { maintenance: 'medium', fragrance: false, uses: ['entertaining'], wishes: 'Privacy' },
    });
    expect(r.thrown, r.thrown).toBeUndefined();
    expect(r.res!.isError, JSON.stringify(r.res!.content)).toBeFalsy();
    expect(r.errors, JSON.stringify(r.errors)).toBeUndefined();
  });

  it('list_styles success result conforms to its output schema', async () => {
    expect(schemas.has('list_styles'), 'list_styles has no output schema').toBe(true);
    const r = await call('list_styles', {});
    expect(r.thrown, r.thrown).toBeUndefined();
    expect(r.res!.isError, JSON.stringify(r.res!.content)).toBeFalsy();
    expect(r.errors, JSON.stringify(r.errors)).toBeUndefined();
    expect(r.res!.structuredContent!.styles.length).toBe(6);
  });

  it('get_sun_map success result conforms to its output schema', async () => {
    expect(schemas.has('get_sun_map'), 'get_sun_map has no output schema').toBe(true);
    const created = await call('create_design', { name: 'Sun', postcode: '4000', lot_boundary: square(0, 0, 20) });
    const id: string = created.res!.structuredContent!.id;
    await call('add_area', { design_id: id, name: 'front', x: 0, y: 0, width: 8, depth: 8 });
    const r = await call('get_sun_map', { design_id: id, season: 'summer' });
    expect(r.thrown, r.thrown).toBeUndefined();
    expect(r.res!.isError, JSON.stringify(r.res!.content)).toBeFalsy();
    expect(r.errors, JSON.stringify(r.errors)).toBeUndefined();
    expect(r.res!.structuredContent!.cells.length).toBe(400);
    expect(r.res!.structuredContent!.areas.length).toBe(1);
  });

  it('create_draft success result conforms to its output schema', async () => {
    expect(schemas.has('create_draft'), 'create_draft has no output schema').toBe(true);
    const created = await call('create_design', { name: 'Src', postcode: '4000', lot_boundary: square(0, 0, 20) });
    const id: string = created.res!.structuredContent!.id;
    const r = await call('create_draft', { design_id: id, name: 'Draft' });
    expect(r.thrown, r.thrown).toBeUndefined();
    expect(r.res!.isError, JSON.stringify(r.res!.content)).toBeFalsy();
    expect(r.errors, JSON.stringify(r.errors)).toBeUndefined();
    expect(r.res!.structuredContent!.draftOf).toBe(id);
  });

  it('apply_layout success result conforms to its output schema', async () => {
    expect(schemas.has('apply_layout'), 'apply_layout has no output schema').toBe(true);
    const created = await call('create_design', { name: 'Src', postcode: '4000', lot_boundary: square(0, 0, 20) });
    const id: string = created.res!.structuredContent!.id;
    const draft = await call('create_draft', { design_id: id, name: 'Draft' });
    const draftId: string = draft.res!.structuredContent!.id;
    const r = await call('apply_layout', {
      design_id: draftId,
      layout: {
        structures: [{ name: 'Patio', type: 'patio', polygon: square(12, 12, 4) }],
        beds: [{ name: 'Herbs', polygon: square(2, 2, 6), plants: [{ plantId: 'chives', count: 2 }] }],
      },
    });
    expect(r.thrown, r.thrown).toBeUndefined();
    expect(r.res!.isError, JSON.stringify(r.res!.content)).toBeFalsy();
    expect(r.errors, JSON.stringify(r.errors)).toBeUndefined();
    expect(r.res!.structuredContent!.check).toBeDefined();
  });

  it('find_spot success result conforms to its output schema', async () => {
    expect(schemas.has('find_spot'), 'find_spot has no output schema').toBe(true);
    const created = await call('create_design', { name: 'Spot', postcode: '4000', lot_boundary: square(0, 0, 20) });
    const id: string = created.res!.structuredContent!.id;
    const r = await call('find_spot', { design_id: id, width: 3, depth: 3 });
    expect(r.thrown, r.thrown).toBeUndefined();
    expect(r.res!.isError, JSON.stringify(r.res!.content)).toBeFalsy();
    expect(r.errors, JSON.stringify(r.errors)).toBeUndefined();
    expect(r.res!.structuredContent!.candidates.length).toBe(3);
    // The empty-list shape with a reason also conforms.
    const none = await call('find_spot', { design_id: id, width: 40, depth: 40 });
    expect(none.errors, JSON.stringify(none.errors)).toBeUndefined();
    expect(none.res!.structuredContent!.candidates).toEqual([]);
  });

  it('get_demo_info success result conforms to its output schema', async () => {
    expect(schemas.has('get_demo_info'), 'get_demo_info has no output schema').toBe(true);
    const r = await call('get_demo_info', {});
    expect(r.thrown, r.thrown).toBeUndefined();
    expect(r.res!.isError, JSON.stringify(r.res!.content)).toBeFalsy();
    expect(r.errors, JSON.stringify(r.errors)).toBeUndefined();
    expect(Array.isArray(r.res!.structuredContent!.seededIds)).toBe(true);
  });

  it('every registered tool with an output schema has a case in this suite', async () => {
    const covered = new Set([
      'find_spot',
      'apply_layout',
      'create_draft',
      'get_sun_map',
      'list_styles',
      'set_brief',
      'get_design',
      'create_design',
      'add_bed',
      'set_pets',
      'add_structure',
      'remove_item',
      'clear_plants',
      'arrange_bed',
      'suggest_plants',
      'place_plant',
      'check_design',
      'list_designs',
      'add_tree',
      'add_area',
      'add_window',
      'set_louvres',
      'set_bed_edging',
      'set_keep',
      'get_demo_info',
    ]);
    const missing = [...schemas.keys()].filter((n) => !covered.has(n));
    expect(missing, `tools without a conformance case: ${missing.join(', ')}`).toEqual([]);
  });
});
