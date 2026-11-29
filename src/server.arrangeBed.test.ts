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

/** Validates: Requirements 8.2, 8.3, 9.2, 9.4, 9.5, 9.6, 9.7, 12.8, 12.15 */

const SEED_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const MISSING_ID = '8b1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a33';
const BED_ID = 'ad1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a55';
const TINY_BED_ID = 'ad1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a56';
const MISSING_BED_ID = 'ad1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a99';

const rect = (x0: number, y0: number, x1: number, y1: number) =>
  [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ] as Design['lotBoundary'];

const placement = (n: number, plantId: string, bedId: string, position: [number, number], spread: number) => ({
  id: `be1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a${String(n).padStart(2, '0')}`,
  plantId,
  bedId,
  position,
  spread,
});

const seed: Design = {
  id: SEED_ID,
  name: 'Seed',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: rect(0, 0, 20, 20),
  structures: [],
  beds: [
    { id: BED_ID, name: 'Main', polygon: rect(1, 1, 7, 7), surface: 'mulch' },
    { id: TINY_BED_ID, name: 'Tiny', polygon: rect(10, 10, 11, 11), surface: 'mulch' },
  ],
  plantPlacements: [
    placement(1, 'chives', BED_ID, [4, 4], 0.3),
    placement(2, 'cherry_tomato', BED_ID, [4.1, 4.1], 0.6),
    placement(3, 'basil', BED_ID, [3.9, 4.2], 0.4),
    placement(4, 'meyer_lemon', TINY_BED_ID, [10.5, 10.5], 2),
    placement(5, 'meyer_lemon', TINY_BED_ID, [10.5, 10.6], 2),
  ],
  hasPets: false,
};

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Design;
  _meta?: Record<string, unknown>;
};

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;
let listChanged = 0;

async function setup(design: Design) {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-arrange-'));
  await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(design, null, 2));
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
}

beforeEach(() => setup(seed));

afterEach(async () => {
  await closeAll();
  await rm(dir, { recursive: true, force: true });
});

const arrange = (args: Record<string, unknown>) =>
  client.callTool({ name: 'arrange_bed', arguments: args }) as Promise<Res>;
const text = (r: Res) => r.content?.[0]?.text ?? '';
const stored = () => readFile(path.join(dir, `${SEED_ID}.json`), 'utf8');
const settle = () => new Promise((r) => setTimeout(r, 10));

describe('arrange_bed', () => {
  it('saves the arranged design, returns it and notifies that the list changed', async () => {
    const r = await arrange({ design_id: SEED_ID, bed_id: BED_ID });
    expect(r.isError).toBeFalsy();
    const saved = JSON.parse(await stored()) as Design;
    expect(r.structuredContent).toEqual(saved);
    expect(saved.plantPlacements.map((p) => p.id)).toEqual(seed.plantPlacements.map((p) => p.id));
    expect(saved.plantPlacements.find((p) => p.id === seed.plantPlacements[0]!.id)!.position).not.toEqual([4, 4]);
    expect(saved.plantPlacements.slice(3)).toEqual(seed.plantPlacements.slice(3));
    await settle();
    expect(listChanged).toBe(1);
  });

  it('with northAngle 90 puts the tallest plant at the smallest x', async () => {
    await closeAll();
    await rm(dir, { recursive: true, force: true });
    // A narrow bed with wide plants puts one plant in each row.
    const narrow = rect(1, 1, 8, 2.5);
    await setup({
      ...seed,
      northAngle: 90,
      beds: [{ id: BED_ID, name: 'Main', polygon: narrow, surface: 'mulch' }, seed.beds[1]!],
      plantPlacements: [
        placement(1, 'chives', BED_ID, [4, 1.7], 1.2),
        placement(2, 'cherry_tomato', BED_ID, [5, 1.7], 1.2),
        placement(3, 'basil', BED_ID, [3, 1.7], 1.2),
      ],
    });
    const r = await arrange({ design_id: SEED_ID, bed_id: BED_ID });
    expect(r.isError).toBeFalsy();
    const ps = r.structuredContent!.plantPlacements.filter((p) => p.bedId === BED_ID);
    const tallest = ps.find((p) => p.plantId === 'cherry_tomato')!;
    for (const p of ps.filter((q) => q !== tallest)) {
      expect(tallest.position[0]).toBeLessThanOrEqual(p.position[0]);
    }
    const shortest = ps.find((p) => p.plantId === 'chives')!;
    expect(tallest.position[0]).toBeLessThan(shortest.position[0]);
  });

  it('returns does_not_fit, leaves the stored design unchanged and sends no notification', async () => {
    const before = await stored();
    const r = await arrange({ design_id: SEED_ID, bed_id: TINY_BED_ID });
    expect(r.isError).toBe(true);
    expect(r._meta?.code).toBe('does_not_fit');
    expect(text(r)).toContain('Tiny');
    expect(await stored()).toBe(before);
    await settle();
    expect(listChanged).toBe(0);
  });

  it('rejects a missing or non-string design_id and bed_id naming the field', async () => {
    const before = await stored();
    for (const bad of [undefined, null, 5, {}]) {
      const a = await arrange({ design_id: bad, bed_id: BED_ID });
      expect(a.isError).toBe(true);
      expect(text(a)).toContain('design_id');
      const b = await arrange({ design_id: SEED_ID, bed_id: bad });
      expect(b.isError).toBe(true);
      expect(text(b)).toContain('bed_id');
    }
    expect(await stored()).toBe(before);
    await settle();
    expect(listChanged).toBe(0);
  });

  it('returns bed_not_found listing the bed ids for an unknown bed, without saving', async () => {
    const before = await stored();
    const r = await arrange({ design_id: SEED_ID, bed_id: MISSING_BED_ID });
    expect(r.isError).toBe(true);
    expect(r._meta?.code).toBe('bed_not_found');
    expect(text(r)).toContain(BED_ID);
    expect(text(r)).toContain(TINY_BED_ID);
    expect(await stored()).toBe(before);
    await settle();
    expect(listChanged).toBe(0);
  });

  it('returns design_not_found for a missing design and sends no notification', async () => {
    const r = await arrange({ design_id: MISSING_ID, bed_id: BED_ID });
    expect(r.isError).toBe(true);
    expect(r._meta?.code).toBe('design_not_found');
    expect(text(r)).toBe('NOT_FOUND: No design with the given design_id exists.');
    await settle();
    expect(listChanged).toBe(0);
  });
});
