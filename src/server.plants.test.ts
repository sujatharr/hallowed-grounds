import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const SEED_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const MISSING_ID = '8b1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a33';
const STRUCTURE_ID = '9c1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a44';
const BED_ID = 'ad1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a55';
const PLACEMENT_ID = 'be1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a66';

const square = (x: number, y: number, s: number) => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

const seed: Design = {
  id: SEED_ID,
  name: 'Seed',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: square(0, 0, 20) as Design['lotBoundary'],
  structures: [
    { id: STRUCTURE_ID, name: 'Shed', type: 'shed', polygon: square(10, 10, 4) as Design['lotBoundary'] },
  ],
  beds: [{ id: BED_ID, name: 'Existing', polygon: square(1, 1, 2) as Design['lotBoundary'], surface: 'mulch' }],
  plantPlacements: [{ id: PLACEMENT_ID, plantId: 'basil', bedId: BED_ID, position: [2, 2], spread: 0.5 }],
};

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, unknown>;
};

const catalogue = loadCatalogue();
let dir: string;
let client: Client;
let closeAll: () => Promise<void>;

async function connect(dataDir: string): Promise<void> {
  const store = new DesignStore(dataDir);
  await store.init();
  const server = createServer(store, catalogue);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  closeAll = async () => {
    await client.close();
    await server.close();
  };
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-plants-'));
  await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(seed, null, 2));
  await connect(dir);
});

afterEach(async () => {
  await closeAll();
  await rm(dir, { recursive: true, force: true });
});

const call = (name: string, args: Record<string, unknown>) =>
  client.callTool({ name, arguments: args }) as Promise<Res>;
const text = (r: Res) => r.content?.[0]?.text ?? '';
const stored = async () => readFile(path.join(dir, `${SEED_ID}.json`), 'utf8');

function expectError(r: Res, pattern: RegExp): void {
  expect(r.isError).toBe(true);
  expect(r.content).toHaveLength(1);
  expect(text(r)).toMatch(pattern);
}

describe('plant tools: listing and annotations', () => {
  it('lists the plant tools and set_pets with the right readOnlyHint', async () => {
    const { tools } = await client.listTools();
    const byName = new Map(tools.map((t) => [t.name, t]));
    expect(byName.get('set_pets')!.annotations?.readOnlyHint).not.toBe(true);
    for (const name of ['suggest_plants', 'place_plant', 'check_design', 'set_pets']) {
      expect(byName.has(name)).toBe(true);
    }
    expect(byName.get('suggest_plants')!.annotations?.readOnlyHint).toBe(true);
    expect(byName.get('check_design')!.annotations?.readOnlyHint).toBe(true);
    expect(byName.get('place_plant')!.annotations?.readOnlyHint).not.toBe(true);
  });
});

describe('suggest_plants', () => {
  it('returns suggestions, bed sun hours and location for a valid call', async () => {
    const r = await call('suggest_plants', { design_id: SEED_ID, bed_id: BED_ID });
    expect(r.isError).toBeFalsy();
    const body = r.structuredContent as {
      suggestions: unknown[];
      bed: { id: string; summerHours: number; winterHours: number };
      location: unknown;
    };
    expect(Array.isArray(body.suggestions)).toBe(true);
    expect(body.suggestions.length).toBeLessThanOrEqual(10);
    expect(body.bed.id).toBe(BED_ID);
    expect(typeof body.bed.summerHours).toBe('number');
    expect(typeof body.bed.winterHours).toBe('number');
    expect(body.location).toBeDefined();
  });

  it('rejects an unknown bed_id', async () => {
    expectError(await call('suggest_plants', { design_id: SEED_ID, bed_id: 'nope' }), /bed_id/);
  });
});

describe('place_plant', () => {
  it('places a plant and returns warnings equal to checkDesign for the new placement', async () => {
    const r = await call('place_plant', {
      design_id: SEED_ID,
      bed_id: BED_ID,
      plant_id: 'basil',
      position: [1.5, 1.5],
    });
    expect(r.isError).toBeFalsy();
    const body = r.structuredContent as unknown as Design & { warnings: unknown[] };
    const added = body.plantPlacements.find((p) => p.id !== PLACEMENT_ID);
    expect(added).toBeDefined();
    const onDisk = JSON.parse(await stored()) as Design;
    expect(onDisk.plantPlacements).toHaveLength(2);
    const expected = checkDesign(onDisk, catalogue, new Date().getFullYear()).warnings.filter(
      (w) => w.placementId === added!.id,
    );
    expect(body.warnings).toEqual(expected);
  });

  it('rejects an unknown plant_id and leaves the design unchanged', async () => {
    const before = await stored();
    const r = await call('place_plant', {
      design_id: SEED_ID,
      bed_id: BED_ID,
      plant_id: 'no_such_plant',
      position: [1.5, 1.5],
    });
    expectError(r, /no_such_plant/);
    expect(await stored()).toBe(before);
  });
});

describe('check_design', () => {
  it('returns beds, warnings and location', async () => {
    const r = await call('check_design', { design_id: SEED_ID });
    expect(r.isError).toBeFalsy();
    const body = r.structuredContent as { beds: Array<{ id: string }>; warnings: unknown[]; location: unknown };
    expect(body.beds.map((b) => b.id)).toEqual([BED_ID]);
    expect(Array.isArray(body.warnings)).toBe(true);
    expect(body.location).toBeDefined();
  });

  it('returns not-found for an unknown design', async () => {
    expectError(await call('check_design', { design_id: MISSING_ID }), /^NOT_FOUND:/);
  });
});

// Whole-Design sun hours are slow, so these use fewer runs.
const plantIds = catalogue.searchPlants({}).map((p) => p.id);
const designArb = fc.record({
  sx: fc.double({ min: 4, max: 14, noNaN: true }).map((n) => n + 0),
  sy: fc.double({ min: 4, max: 14, noNaN: true }).map((n) => n + 0),
  northAngle: fc.integer({ min: 0, max: 359 }),
  placements: fc.array(
    fc.record({
      plantId: fc.constantFrom(...plantIds),
      x: fc.double({ min: 1.2, max: 2.8, noNaN: true }).map((n) => n + 0),
      y: fc.double({ min: 1.2, max: 2.8, noNaN: true }).map((n) => n + 0),
    }),
    { maxLength: 3 },
  ),
});

function buildDesign(o: typeof designArb extends fc.Arbitrary<infer T> ? T : never): Design {
  return {
    ...seed,
    northAngle: o.northAngle,
    structures: [
      { id: STRUCTURE_ID, name: 'Shed', type: 'shed', polygon: square(o.sx, o.sy, 3) as Design['lotBoundary'] },
    ],
    plantPlacements: o.placements.map((p, i) => ({
      id: `pp${i}`,
      plantId: p.plantId,
      bedId: BED_ID,
      position: [p.x, p.y] as [number, number],
      spread: 0.4,
    })),
  };
}

describe('read-only tools', () => {
  // Feature: plants-and-sun, Property 32: suggest_plants never changes the stored Design
  // **Validates: Requirements 7.18**
  it('Property 32: suggest_plants never changes the stored Design', async () => {
    const filters = fc.record(
      {
        pet_safe: fc.boolean(),
        edible: fc.boolean(),
        native: fc.boolean(),
        low_water: fc.boolean(),
      },
      { requiredKeys: [] },
    );
    await fc.assert(
      fc.asyncProperty(designArb, filters, async (o, f) => {
        await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(buildDesign(o), null, 2));
        const before = await stored();
        const r = await call('suggest_plants', { design_id: SEED_ID, bed_id: BED_ID, ...f });
        expect(r.isError).toBeFalsy();
        expect(await stored()).toBe(before);
      }),
      { numRuns: 25 },
    );
  }, 30_000);

  // Feature: plants-and-sun, Property 48: check_design never changes the stored Design
  // **Validates: Requirements 9.16**
  it('Property 48: check_design never changes the stored Design', async () => {
    await fc.assert(
      fc.asyncProperty(designArb, async (o) => {
        await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(buildDesign(o), null, 2));
        const before = await stored();
        const r = await call('check_design', { design_id: SEED_ID });
        expect(r.isError).toBeFalsy();
        expect(await stored()).toBe(before);
      }),
      { numRuns: 25 },
    );
  }, 30_000);
});
