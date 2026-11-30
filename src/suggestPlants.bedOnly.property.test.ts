// Feature: designer, Property 16: suggest_plants on a bed with no Brief matches the pre-feature behaviour
//
// Approved decision: a bed-only call (no style_id, no limit, no Brief) returns the old output
// unchanged, even when the design has pets. The expected value is computed by the unchanged
// pre-feature `suggestPlants` scoring function and `bedSunHours`, never by the new
// `suggestPlantsForFootprint` path. Like src/golden.designer.preservation.test.ts, it runs against
// the original 37-plant subset of the catalogue (every id not in the two docs files), so the
// 14 merged plants do not affect the comparison.
//
// **Validates: Requirements 4.15**
import { readFileSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JsonPlantCatalogue, loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import { suggestPlants } from './suggestPlants.js';
import { bedSunHours } from './sun/sunHours.js';
import { defaultAnalysisDates } from './sun/sunPosition.js';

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

const readIds = (rel: string): string[] =>
  (JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8')) as Array<{ id: string }>).map((p) => p.id);
const MERGED_IDS = new Set([
  ...readIds('../docs/new-plants.json'),
  ...readIds('../docs/new-plants-low-maintenance.json'),
]);
const catalogue = new JsonPlantCatalogue(loadCatalogue().searchPlants({}).filter((p) => !MERGED_IDS.has(p.id)));

let dir: string;
let store: DesignStore;
let client: Client;
let closeAll: () => Promise<void>;

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-suggest-bedonly-'));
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

afterAll(async () => {
  await closeAll();
  await rm(dir, { recursive: true, force: true });
});

const text = (r: Res) => (r.content ?? []).map((c) => c.text ?? '').join('');
async function ok(name: string, args: Record<string, unknown>): Promise<Res> {
  const r = (await client.callTool({ name, arguments: args })) as Res;
  expect(r.isError, `${name}: ${text(r)}`).toBeFalsy();
  return r;
}

const caseArb = fc.record({
  hasPets: fc.boolean(),
  shedHeight: fc.integer({ min: 2, max: 8 }),
  bed: fc.record({
    x: fc.integer({ min: 1, max: 12 }),
    y: fc.integer({ min: 1, max: 6 }),
    w: fc.integer({ min: 1, max: 5 }),
    h: fc.integer({ min: 1, max: 3 }),
  }),
  filters: fc.record(
    {
      pet_safe: fc.boolean(),
      edible: fc.boolean(),
      native: fc.boolean(),
      low_water: fc.boolean(),
    },
    { requiredKeys: [] },
  ),
});

describe('suggest_plants bed-only (Property 16)', () => {
  it('equals the pre-feature suggestPlants scoring for any bed-only call with no Brief', async () => {
    await fc.assert(
      fc.asyncProperty(caseArb, async ({ hasPets, shedHeight, bed, filters }) => {
        const created = await ok('create_design', {
          name: 'Bed only',
          postcode: '4000',
          lot_boundary: rect(0, 0, 20, 20),
          has_pets: hasPets,
        });
        const id: string = created.structuredContent!.id;
        await ok('add_structure', {
          design_id: id,
          name: 'Shed',
          type: 'shed',
          polygon: rect(5, 10, 14, 12),
          height: shedHeight,
        });
        await ok('add_bed', {
          design_id: id,
          name: 'Bed',
          polygon: rect(bed.x, bed.y, bed.x + bed.w, bed.y + bed.h),
          surface: 'mulch',
        });

        const loaded = await store.load(id);
        if (loaded.status !== 'ok') throw new Error('could not load design');
        const design = loaded.design;
        expect(design.brief).toBeUndefined();
        const stored = design.beds[0]!;

        const actual = await ok('suggest_plants', { design_id: id, bed_id: stored.id, ...filters });

        const [summerDate, , winterDate] = defaultAnalysisDates(new Date().getFullYear());
        const summer = bedSunHours(stored.polygon, stored.enclosureId, design, summerDate!);
        const winter = bedSunHours(stored.polygon, stored.enclosureId, design, winterDate!);
        const expected = suggestPlants(stored, summer, winter, catalogue, {
          ...(filters.pet_safe ? { petSafe: true } : {}),
          ...(filters.edible ? { edible: true } : {}),
          ...(filters.native ? { native: true } : {}),
          ...(filters.low_water ? { lowWater: true } : {}),
        });

        const got = actual.structuredContent!.suggestions as Array<Record<string, unknown>>;
        expect(got).toEqual(JSON.parse(JSON.stringify(expected)));
        for (const s of got) expect(s).not.toHaveProperty('reasons');
        expect(actual.structuredContent).not.toHaveProperty('footprint');
      }),
      { numRuns: 20 },
    );
  });
});
