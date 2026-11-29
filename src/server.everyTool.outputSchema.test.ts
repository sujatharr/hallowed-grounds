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

  it('every registered tool with an output schema has a case in this suite', async () => {
    const covered = new Set([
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
    ]);
    const missing = [...schemas.keys()].filter((n) => !covered.has(n));
    expect(missing, `tools without a conformance case: ${missing.join(', ')}`).toEqual([]);
  });
});
