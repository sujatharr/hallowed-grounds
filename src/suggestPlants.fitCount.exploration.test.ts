/**
 * designer-fit task 1 (bug condition exploration): the suggest_plants tool output gains
 * `fitCount` and, when it is 0, a `fitNote` naming the winter and summer hours.
 * MUST FAIL on unfixed code: neither field exists.
 *
 * Feature: designer-fit, Property 1
 * **Validates: Requirements 2.1, 2.2**
 */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

type Res = { isError?: boolean; content?: Array<{ type: string; text?: string }>; structuredContent?: Record<string, any> };

const rect = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const OPEN = rect(1, 1, 7, 7);
const SHADED = rect(6, 7, 12, 9.5);

const catalogue = loadCatalogue();
let dir: string;
let client: Client;
let closeAll: () => Promise<void>;
let designId: string;

const text = (r: Res) => (r.content ?? []).map((c) => c.text ?? '').join('');
const call = (name: string, args: Record<string, unknown>) =>
  client.callTool({ name, arguments: args }) as Promise<Res>;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-fitcount-'));
  const store = new DesignStore(dir);
  await store.init();
  const server = createServer(store, catalogue);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  closeAll = async () => {
    await client.close();
    await server.close();
  };
  const created = await call('create_design', {
    name: 'Fit',
    postcode: '4000',
    lot_boundary: rect(0, 0, 20, 20),
    has_pets: false,
  });
  designId = created.structuredContent!.id;
  const shed = await call('add_structure', { design_id: designId, name: 'Tall shed', type: 'shed', polygon: rect(5, 10, 14, 12), height: 6 });
  expect(shed.isError, text(shed)).toBeFalsy();
});

afterEach(async () => {
  await closeAll();
  await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
});

const check = (out: Record<string, any>) => {
  const list = out.suggestions as Array<{ fits?: boolean }>;
  const { summerHours, winterHours } = out.footprint as { summerHours: number; winterHours: number };
  expect(typeof out.fitCount, 'fitCount missing').toBe('number');
  expect(out.fitCount).toBeGreaterThanOrEqual(list.filter((s) => s.fits === true).length);
  if (out.fitCount === 0) {
    expect(String(out.fitNote)).toContain(winterHours.toFixed(1));
    expect(String(out.fitNote)).toContain(summerHours.toFixed(1));
  }
};

describe('suggest_plants fitCount', () => {
  it('reports fitCount for a polygon footprint', async () => {
    for (const polygon of [OPEN, SHADED]) {
      const r = await call('suggest_plants', { design_id: designId, polygon, limit: 50 });
      expect(r.isError, text(r)).toBeFalsy();
      check(r.structuredContent!);
    }
  }, 30_000);

  it('reports fitCount for each footprint of a batch call', async () => {
    const r = await call('suggest_plants', {
      design_id: designId,
      footprints: [
        { label: 'open', polygon: OPEN },
        { label: 'shaded', polygon: SHADED },
      ],
      limit: 50,
    });
    expect(r.isError, text(r)).toBeFalsy();
    const results = r.structuredContent!.results as Array<Record<string, any>>;
    expect(results).toHaveLength(2);
    for (const entry of results) check(entry);
  }, 30_000);
});
