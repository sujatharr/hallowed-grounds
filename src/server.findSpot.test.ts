import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

/** Feature: designer-polish. Validates: Requirements 2.1, 2.15 to 2.19 */

const SEED_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a77';
const MISSING_ID = '8b1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a78';

const rect = (x0: number, y0: number, x1: number, y1: number) =>
  [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ] as Design['lotBoundary'];

const seed: Design = {
  id: SEED_ID,
  name: 'Spot',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: rect(0, 0, 14, 14),
  structures: [
    { id: 'house-1', name: 'House', type: 'house', polygon: rect(0, 10, 14, 14), height: 6 },
  ],
  beds: [],
  plantPlacements: [],
  hasPets: false,
};

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: {
    candidates: { x: number; y: number; width: number; depth: number; rotation: number; distanceToNear: number | null }[];
    reason?: string;
  };
  _meta?: Record<string, unknown>;
};

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-findspot-'));
  await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(seed, null, 2));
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
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const call = (args: Record<string, unknown>) => client.callTool({ name: 'find_spot', arguments: args }) as Promise<Res>;
const text = (r: Res) => r.content?.[0]?.text ?? '';

describe('find_spot tool', () => {
  it('is listed as a read-only tool', async () => {
    const tools = await client.listTools();
    const t = tools.tools.find((x) => x.name === 'find_spot');
    expect(t).toBeDefined();
    expect(t!.annotations?.readOnlyHint).toBe(true);
  });

  it('returns candidates and leaves the stored design unchanged', async () => {
    const before = await readFile(path.join(dir, `${SEED_ID}.json`), 'utf8');
    const r = await call({ design_id: SEED_ID, width: 3, depth: 3, near_id: 'house-1' });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent!.candidates.length).toBe(3);
    for (const c of r.structuredContent!.candidates) {
      expect(c.width).toBe(3);
      expect(c.depth).toBe(3);
      expect(c.y + c.depth).toBeLessThanOrEqual(10 + 1e-9);
    }
    expect(await readFile(path.join(dir, `${SEED_ID}.json`), 'utf8')).toBe(before);
  });

  it('honours limit', async () => {
    const r = await call({ design_id: SEED_ID, width: 2, depth: 2, limit: 1 });
    expect(r.structuredContent!.candidates.length).toBe(1);
  });

  it('returns an empty list with a reason, not an error, when nothing fits', async () => {
    const r = await call({ design_id: SEED_ID, width: 30, depth: 30 });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent!.candidates).toEqual([]);
    expect(r.structuredContent!.reason).toContain('30 m by 30 m');
  });

  it('names the design_id input when the design does not exist', async () => {
    const r = await call({ design_id: MISSING_ID, width: 2, depth: 2 });
    expect(r.isError).toBe(true);
    expect(r._meta?.code).toBe('design_not_found');
  });

  it('names a bad width, limit, area and near_id', async () => {
    expect(text(await call({ design_id: SEED_ID, width: 0, depth: 2 }))).toMatch(/^width/);
    expect(text(await call({ design_id: SEED_ID, width: 2, depth: 2, limit: 0 }))).toMatch(/^limit/);
    const area = await call({ design_id: SEED_ID, width: 2, depth: 2, area: 'nowhere' });
    expect(area.isError).toBe(true);
    expect(text(area)).toContain('nowhere');
    const near = await call({ design_id: SEED_ID, width: 2, depth: 2, near_id: 'nothing' });
    expect(near.isError).toBe(true);
    expect(text(near)).toContain('House');
  });
});
