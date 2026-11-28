import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { ResourceListChangedNotificationSchema } from '@modelcontextprotocol/sdk/types.js';
import * as fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const SEED_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const MISSING_ID = '8b1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a33';
const BED_ID = 'ad1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a55';

const square = (x: number, y: number, s: number) =>
  [
    [x, y],
    [x + s, y],
    [x + s, y + s],
    [x, y + s],
  ] as Design['lotBoundary'];

const seed: Design = {
  id: SEED_ID,
  name: 'Seed',
  postcode: '4000',
  northAngle: 30,
  lotBoundary: square(0, 0, 20),
  structures: [{ id: '9c1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a44', name: 'Shed', type: 'shed', polygon: square(10, 10, 4) }],
  beds: [{ id: BED_ID, name: 'Existing', polygon: square(1, 1, 2), surface: 'mulch' }],
  plantPlacements: [
    { id: 'be1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a66', plantId: 'basil', bedId: BED_ID, position: [2, 2], spread: 0.5 },
  ],
  hasPets: false,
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
let listChanged = 0;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-pets-'));
  await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(seed, null, 2));
  const store = new DesignStore(dir);
  await store.init();
  const server = createServer(store, catalogue);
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

const call = (name: string, args: Record<string, unknown>) =>
  client.callTool({ name, arguments: args }) as Promise<Res>;
const text = (r: Res) => r.content?.[0]?.text ?? '';
const stored = async () => readFile(path.join(dir, `${SEED_ID}.json`), 'utf8');
const settle = () => new Promise((r) => setTimeout(r, 10));

const lot = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
];

describe('set_pets', () => {
  it('is listed with design_id and has_pets inputs and a description naming the warning behaviour', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'set_pets')!;
    expect(Object.keys(tool.inputSchema.properties ?? {}).sort()).toEqual(['design_id', 'has_pets']);
    expect(tool.annotations?.readOnlyHint).not.toBe(true);
    expect(tool.description).toMatch(/ASPCA/);
    expect(tool.description).toMatch(/toxic/);
    expect(tool.description).toMatch(/whether or not/);
  });

  it('sets hasPets, persists it, notifies and returns the whole Design', async () => {
    const r = await call('set_pets', { design_id: SEED_ID, has_pets: true });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toEqual({ ...seed, hasPets: true });
    expect(JSON.parse(await stored())).toEqual({ ...seed, hasPets: true });
    await settle();
    expect(listChanged).toBe(1);
  });

  it('rejects an invalid design_id naming the field', async () => {
    const before = await stored();
    const r = await call('set_pets', { design_id: 'ABC', has_pets: true });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('design_id');
    expect(await stored()).toBe(before);
  });

  it('rejects a non-boolean has_pets naming the field', async () => {
    const before = await stored();
    for (const bad of ['true', 1, null, undefined]) {
      const r = await call('set_pets', { design_id: SEED_ID, has_pets: bad });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain('has_pets');
    }
    expect(await stored()).toBe(before);
    await settle();
    expect(listChanged).toBe(0);
  });

  it('returns NOT_FOUND for an unknown design and sends no notification', async () => {
    const r = await call('set_pets', { design_id: MISSING_ID, has_pets: true });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe('NOT_FOUND: No design with the given design_id exists.');
    await settle();
    expect(listChanged).toBe(0);
  });

  // Feature: plants-and-sun, Property 57: set_pets changes only hasPets
  // **Validates: Requirements 21.6, 21.9**
  it('Property 57: set_pets changes only hasPets', async () => {
    await fc.assert(
      fc.asyncProperty(fc.boolean(), fc.boolean(), fc.integer({ min: 0, max: 359 }), async (initial, flag, angle) => {
        const start: Design = { ...seed, hasPets: initial, northAngle: angle };
        await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(start, null, 2));
        const r = await call('set_pets', { design_id: SEED_ID, has_pets: flag });
        expect(r.isError).toBeFalsy();
        expect(r.structuredContent).toEqual({ ...start, hasPets: flag });
        expect(JSON.parse(await stored())).toEqual({ ...start, hasPets: flag });
      }),
      { numRuns: 100 },
    );
  }, 60_000);
});

describe('create_design has_pets', () => {
  it('stores has_pets true as hasPets', async () => {
    const r = await call('create_design', { name: 'P', postcode: '4000', lot_boundary: lot, has_pets: true });
    expect(r.isError).toBeFalsy();
    const d = r.structuredContent as unknown as Design;
    expect(d.hasPets).toBe(true);
    const onDisk = JSON.parse(await readFile(path.join(dir, `${d.id}.json`), 'utf8')) as Design;
    expect(onDisk.hasPets).toBe(true);
  });

  it('creates a Design with hasPets false when has_pets is omitted', async () => {
    const r = await call('create_design', { name: 'P', postcode: '4000', lot_boundary: lot });
    expect(r.isError).toBeFalsy();
    const d = r.structuredContent as unknown as Design;
    expect(d.hasPets).toBe(false);
    const got = await call('get_design', { design_id: d.id });
    expect((got.structuredContent as unknown as Design).hasPets).toBe(false);
  });

  it('rejects a non-boolean has_pets naming the field', async () => {
    const r = await call('create_design', { name: 'P', postcode: '4000', lot_boundary: lot, has_pets: 'yes' });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('has_pets');
  });

  it('mentions has_pets in the description', async () => {
    const { tools } = await client.listTools();
    expect(tools.find((t) => t.name === 'create_design')!.description).toContain('has_pets');
  });
});
