import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Ajv } from 'ajv';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

// Conformance: every successful tool reply must validate against the outputSchema that
// the server advertises through listTools. Catches drift between schemas and handlers.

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
let client: Client;
let closeAll: () => Promise<void>;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-outschema-'));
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

describe('declared outputSchema matches real tool output', () => {
  it('validates every tool reply against its listed outputSchema', async () => {
    const { tools } = await client.listTools();
    const schemas = new Map(tools.filter((t) => t.outputSchema).map((t) => [t.name, t.outputSchema]));
    const ajv = new Ajv({ strict: false });
    const covered = new Set<string>();

    const call = async (name: string, args: Record<string, unknown>): Promise<Record<string, any>> => {
      const res = (await client.callTool({ name, arguments: args })) as Res;
      expect(res.isError, `${name} returned an error: ${JSON.stringify(res.content)}`).toBeFalsy();
      const schema = schemas.get(name);
      if (schema) {
        const validate = ajv.compile(schema);
        const ok = validate(res.structuredContent);
        expect(ok, `${name} output invalid: ${JSON.stringify(validate.errors)}`).toBe(true);
        covered.add(name);
      }
      return res.structuredContent!;
    };

    const created = await call('create_design', {
      name: 'Conformance',
      postcode: '4000',
      lot_boundary: square(0, 0, 20),
      has_pets: true,
    });
    const id: string = created.id;
    await call('add_structure', { design_id: id, name: 'House', type: 'house', polygon: square(12, 12, 5) });
    const withBed = await call('add_bed', { design_id: id, name: 'Bed', polygon: square(2, 2, 4), surface: 'mulch' });
    const bedId: string = withBed.beds[0].id;

    const toxic = await call('place_plant', { design_id: id, bed_id: bedId, plant_id: 'chives', position: [3, 3] });
    expect(Array.isArray(toxic.warnings)).toBe(true);
    const unlisted = await call('place_plant', {
      design_id: id,
      bed_id: bedId,
      plant_id: 'vietnamese_mint',
      position: [5, 5],
    });
    expect(Array.isArray(unlisted.warnings)).toBe(true);

    const petSafe = await call('suggest_plants', { design_id: id, bed_id: bedId, pet_safe: true });
    expect(petSafe.suggestions.length).toBeGreaterThan(0);
    const any = await call('suggest_plants', { design_id: id, bed_id: bedId });
    expect(any.suggestions.length).toBeGreaterThan(0);
    expect(any.suggestions.some((s: any) => s.toxicToPets.status !== 'non_toxic')).toBe(true);

    const checked = await call('check_design', { design_id: id });
    const kinds = new Set<string>(checked.warnings.map((w: any) => w.kind));
    expect(kinds.has('pet_toxic')).toBe(true);
    expect(kinds.has('pet_unlisted')).toBe(true);
    const unlistedWarning = checked.warnings.find((w: any) => w.kind === 'pet_unlisted');
    expect(typeof unlistedWarning.detail).toBe('string');

    const off = await call('set_pets', { design_id: id, has_pets: false });
    expect(off.hasPets).toBe(false);
    const on = await call('set_pets', { design_id: id, has_pets: true });
    expect(on.hasPets).toBe(true);

    await call('get_design', { design_id: id });
    await call('list_designs', {});
    await call('remove_item', { design_id: id, item_id: toxic.plantPlacements[0].id });
    await call('clear_plants', { design_id: id });
    await call('arrange_bed', { design_id: id, bed_id: bedId });

    // Landscape-elements tools (task 8.3): each success result must match its schema.
    const houseId: string = (await call('get_design', { design_id: id })).structures[0].id;
    const roof = await call('add_structure', {
      design_id: id,
      name: 'Roof',
      type: 'louvred_roof',
      polygon: square(14, 2, 4),
    });
    const roofId: string = roof.structures.find((s: any) => s.name === 'Roof').id;
    await call('add_tree', { design_id: id, name: 'Fig', position: [8, 8], height: 5, spread: 3, kind: 'broadleaf' });
    await call('add_area', { design_id: id, name: 'front', x: 0, y: 0, width: 8, depth: 8 });
    await call('add_window', { design_id: id, name: 'Kitchen', structure_id: houseId, position: [12, 14], facing: 'west' });
    await call('set_louvres', { design_id: id, structure_id: roofId, state: 'closed' });
    await call('set_bed_edging', { design_id: id, bed_id: bedId, edging: 'brick' });
    await call('set_keep', { design_id: id, item_id: bedId, keep: true });

    // Designer tools (task 5.2): set_brief returns the full design including the brief.
    const briefed = await call('set_brief', {
      design_id: id,
      brief: { maintenance: 'low', fragrance: true, uses: ['play'], wishes: 'Shade', keepNotes: 'Keep the fig' },
    });
    expect(briefed.brief.maintenance).toBe('low');

    // Designer tools (task 8.3): list_styles returns the whole Style catalogue.
    const listed = await call('list_styles', {});
    expect(listed.styles.length).toBe(6);

    // Designer tools (task 10.2): get_sun_map returns the grid and area summaries.
    const sunMap = await call('get_sun_map', { design_id: id, season: 'winter', cell: 2 });
    expect(sunMap.cellSize).toBe(2);
    expect(sunMap.cells.length).toBeGreaterThan(0);

    // Designer tools (task 13.2): create_draft returns the new Draft; list_designs shows draftOf.
    const draft = await call('create_draft', { design_id: id, name: 'Draft' });
    expect(draft.draftOf).toBe(id);
    const withDraft = await call('list_designs', {});
    expect(withDraft.designs.find((d: any) => d.id === draft.id).draftOf).toBe(id);

    // Designer tools (task 14.3): apply_layout returns the design plus the check result.
    const laid = await call('apply_layout', {
      design_id: draft.id,
      layout: { structures: [{ name: 'Seat patio', type: 'patio', polygon: square(1, 14, 3) }] },
    });
    expect(laid.check.beds.length).toBeGreaterThan(0);

    // Designer-polish: find_spot returns candidates (and a reason when there is none).
    const spots = await call('find_spot', { design_id: id, width: 2, depth: 2, limit: 2 });
    expect(spots.candidates.length).toBeGreaterThan(0);
    const noSpot = await call('find_spot', { design_id: id, width: 50, depth: 50 });
    expect(noSpot.candidates).toEqual([]);

    // Demo protection: get_demo_info returns the seeded ids (empty unless DEMO_SEED is true).
    const demo = await call('get_demo_info', {});
    expect(Array.isArray(demo.seededIds)).toBe(true);

    const missing = [...schemas.keys()].filter((name) => !covered.has(name));
    expect(missing, `tools with an outputSchema but no conformance case: ${missing.join(', ')}`).toEqual([]);
  });

  it('declares an outputSchema for every tool that returns structuredContent', async () => {
    const { tools } = await client.listTools();
    const without = tools.filter((t) => !t.outputSchema).map((t) => t.name);
    expect(without).toEqual([]);
  });
});
