import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const SEED_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const CORRUPT_ID = '7a1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a22';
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
  postcode: '0800',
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

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;

async function connect(dataDir: string): Promise<void> {
  const store = new DesignStore(dataDir);
  await store.init();
  const server = createServer(store);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  closeAll = async () => {
    await client.close();
    await server.close();
  };
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-tools-'));
  await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(seed, null, 2));
  await writeFile(path.join(dir, `${CORRUPT_ID}.json`), '{ not json');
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
  expect(r.content![0].type).toBe('text');
  expect(text(r)).toMatch(pattern);
  expect(r.structuredContent).toBeUndefined();
}

function expectSuccess(r: Res): Design {
  expect(r.isError === undefined || r.isError === false).toBe(true);
  expect(r.content![0].type).toBe('text');
  expect(r.structuredContent).toBeDefined();
  expect(JSON.parse(text(r))).toEqual(r.structuredContent);
  return r.structuredContent as unknown as Design;
}

const validBed = { design_id: SEED_ID, name: 'New', polygon: square(5, 1, 3), surface: 'mulch' };

describe('get_design', () => {
  it('returns the design as text and structuredContent', async () => {
    const d = expectSuccess(await call('get_design', { design_id: SEED_ID }));
    expect(d).toEqual(seed);
  });

  it('rejects invalid design_id naming the field', async () => {
    expectError(await call('get_design', { design_id: '  ' }), /design_id/);
    expectError(await call('get_design', {}), /design_id/);
  });

  it('returns not-found for an unknown design', async () => {
    expectError(await call('get_design', { design_id: MISSING_ID }), /^NOT_FOUND: No design with the given design_id/);
  });

  it('returns a corrupt error for an invalid file, leaving it unchanged', async () => {
    expectError(await call('get_design', { design_id: CORRUPT_ID }), /corrupt|invalid/i);
    expect(await readFile(path.join(dir, `${CORRUPT_ID}.json`), 'utf8')).toBe('{ not json');
  });
});

describe('create_design', () => {
  const valid = { name: 'Yard', postcode: '0800', lot_boundary: square(0, 0, 10) };

  it('creates and persists a design', async () => {
    const d = expectSuccess(await call('create_design', valid));
    expect(d).toMatchObject({ name: 'Yard', postcode: '0800', northAngle: 0, structures: [], beds: [], plantPlacements: [] });
    expect(d.id).toMatch(/^[0-9a-f-]{36}$/);
    const onDisk = JSON.parse(await readFile(path.join(dir, `${d.id}.json`), 'utf8'));
    expect(onDisk).toEqual(d);
  });

  it('rejects bad name, postcode, point count and point values', async () => {
    expectError(await call('create_design', { ...valid, name: '' }), /name/);
    expectError(await call('create_design', { ...valid, postcode: '80' }), /postcode/);
    expectError(await call('create_design', { ...valid, lot_boundary: [[0, 0], [1, 1]] }), /lot_boundary/);
    expectError(
      await call('create_design', { ...valid, lot_boundary: [[0, 0], [1, 1], ['a', 2]] }),
      /lot_boundary\[2\]/,
    );
  });

  it('returns an error on write failure', async () => {
    await rm(dir, { recursive: true, force: true });
    expectError(await call('create_design', valid), /write/i);
    await mkdir(dir, { recursive: true });
  });
});

describe('add_bed', () => {
  it('adds a bed and persists it', async () => {
    const d = expectSuccess(await call('add_bed', validBed));
    expect(d.beds.map((b) => b.name)).toEqual(['Existing', 'New']);
    expect(JSON.parse(await stored())).toEqual(d);
  });

  it('rejects invalid surface, polygon size, name and design_id', async () => {
    const before = await stored();
    expectError(await call('add_bed', { ...validBed, surface: 'sand' }), /surface.*mulch, gravel/);
    expectError(await call('add_bed', { ...validBed, surface: 'lawn' }), /surface.*mulch, gravel/);
    expectError(await call('add_bed', { ...validBed, polygon: [[0, 0], [1, 1]] }), /polygon.*3 to 1000/);
    expectError(await call('add_bed', { ...validBed, name: '' }), /name.*1 to 100/);
    expectError(await call('add_bed', { ...validBed, name: 'x'.repeat(101) }), /name.*1 to 100/);
    expectError(await call('add_bed', { ...validBed, design_id: 'nope' }), /design_id/);
    expect(await stored()).toBe(before);
  });

  it('returns not-found for an unknown design', async () => {
    expectError(await call('add_bed', { ...validBed, design_id: MISSING_ID }), /^NOT_FOUND: No design with the given design_id/);
  });

  it('returns a corrupt error for a corrupt design', async () => {
    expectError(await call('add_bed', { ...validBed, design_id: CORRUPT_ID }), /corrupt|invalid/i);
  });

  it('rejects a duplicate bed name without changing the design', async () => {
    const before = await stored();
    expectError(await call('add_bed', { ...validBed, name: 'Existing' }), /already exists/);
    expect(await stored()).toBe(before);
  });

  it('warns when the bed is outside the lot, naming edge and overshoot, <= 200 chars', async () => {
    const before = await stored();
    // Extends 3 m past lot edge 1 (x = 20).
    const r = await call('add_bed', { ...validBed, polygon: [[17, 1], [23, 1], [23, 3], [17, 3]] });
    expectError(r, /outside the lot boundary.*3\.00 m.*edge 1/);
    expect(text(r).length).toBeLessThanOrEqual(200);
    expect(await stored()).toBe(before);
  });

  it('warns when the bed overlaps a structure, naming it', async () => {
    const before = await stored();
    const r = await call('add_bed', { ...validBed, polygon: square(11, 11, 2) });
    expectError(r, /overlaps structure "Shed"/);
    expect(text(r).length).toBeLessThanOrEqual(200);
    expect(await stored()).toBe(before);
  });

  it('warns when the bed overlaps an existing bed, naming it', async () => {
    const before = await stored();
    // The seeded bed "Existing" is square(1, 1, 2).
    const r = await call('add_bed', { ...validBed, polygon: square(2, 2, 2) });
    expectError(r, /overlaps bed "Existing"/);
    expect(text(r).length).toBeLessThanOrEqual(200);
    expect(await stored()).toBe(before);
  });

  it('returns an error on write failure', async () => {
    // A directory at the temp-file path makes the write fail.
    await mkdir(path.join(dir, `${SEED_ID}.json.tmp`));
    const before = await stored();
    expectError(await call('add_bed', validBed), /write/i);
    expect(await stored()).toBe(before);
  });
});

describe('remove_item', () => {
  it('removes a bed and its plant placements', async () => {
    const d = expectSuccess(await call('remove_item', { design_id: SEED_ID, item_id: BED_ID }));
    expect(d.beds).toEqual([]);
    expect(d.plantPlacements).toEqual([]);
    expect(JSON.parse(await stored())).toEqual(d);
  });

  it('removes a plant placement only', async () => {
    const d = expectSuccess(await call('remove_item', { design_id: SEED_ID, item_id: PLACEMENT_ID }));
    expect(d.beds).toHaveLength(1);
    expect(d.plantPlacements).toEqual([]);
  });

  it('rejects blank item_id and invalid design_id naming the field', async () => {
    expectError(await call('remove_item', { design_id: SEED_ID, item_id: '  ' }), /item_id/);
    expectError(await call('remove_item', { design_id: SEED_ID }), /item_id/);
    expectError(await call('remove_item', { design_id: '', item_id: BED_ID }), /design_id/);
  });

  it('returns item-not-found for an unknown item in an existing design', async () => {
    const before = await stored();
    expectError(await call('remove_item', { design_id: SEED_ID, item_id: 'zzz' }), /item_id.*not|No bed or plant/i);
    expect(await stored()).toBe(before);
  });

  it('returns design not-found when both design and item are unknown', async () => {
    const r = await call('remove_item', { design_id: MISSING_ID, item_id: 'zzz' });
    expectError(r, /^NOT_FOUND: No design with the given design_id/);
  });

  it('returns a corrupt error for a corrupt design', async () => {
    expectError(await call('remove_item', { design_id: CORRUPT_ID, item_id: BED_ID }), /corrupt|invalid/i);
  });

  it('returns an error on write failure', async () => {
    await mkdir(path.join(dir, `${SEED_ID}.json.tmp`));
    const before = await stored();
    expectError(await call('remove_item', { design_id: SEED_ID, item_id: BED_ID }), /write/i);
    expect(await stored()).toBe(before);
  });
});

describe('design:// resource', () => {
  it('returns application/json text for an existing design', async () => {
    const res = await client.readResource({ uri: `design://${SEED_ID}` });
    expect(res.contents).toHaveLength(1);
    expect(res.contents[0].mimeType).toBe('application/json');
    expect(JSON.parse(res.contents[0].text as string)).toEqual(seed);
  });

  it('fails with -32002 for a missing design', async () => {
    await expect(client.readResource({ uri: `design://${MISSING_ID}` })).rejects.toMatchObject({
      code: -32002,
    });
  });
});
