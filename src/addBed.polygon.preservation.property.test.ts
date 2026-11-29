/**
 * Preservation tests for groundskeeper-behaviour (Property 6): `add_bed` with a polygon.
 * Written on UNFIXED code; they must pass before and after the fix.
 *
 * **Validates: Requirements 3.6, 3.11**
 */
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import { validateAddBed } from './validator.js';

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: { beds: Array<{ name: string; surface: string; polygon: number[][] }> };
};

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;
let designId: string;

const rect = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-bedpres-'));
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
  const created = (await client.callTool({
    name: 'create_design',
    arguments: { name: 'Pres', postcode: '4000', lot_boundary: rect(0, 0, 20, 32), northAngle: 90 },
  })) as unknown as { structuredContent: { id: string } };
  designId = created.structuredContent.id;
});

afterEach(async () => {
  await closeAll();
  await rm(dir, { recursive: true, force: true });
});

const addBed = async (args: Record<string, unknown>) =>
  (await client.callTool({ name: 'add_bed', arguments: { design_id: designId, ...args } })) as Res;
const text = (r: Res) => (r.content ?? []).map((c) => c.text ?? '').join('');

describe('add_bed polygon preservation', () => {
  it('accepts a valid rectangle inside the lot and stores polygon, name and surface unchanged', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 0, max: 15 }),
        fc.integer({ min: 0, max: 26 }),
        fc.integer({ min: 1, max: 4 }),
        fc.integer({ min: 1, max: 5 }),
        fc.constantFrom('mulch', 'gravel'),
        async (x, y, w, h, surface) => {
          const polygon = rect(x, y, x + w, y + h);
          const name = `bed-${x}-${y}-${w}-${h}-${surface}`;
          const fresh = (await client.callTool({
            name: 'create_design',
            arguments: { name: 'Fresh', postcode: '4000', lot_boundary: rect(0, 0, 20, 32), northAngle: 90 },
          })) as unknown as { structuredContent: { id: string } };
          designId = fresh.structuredContent.id;
          const r = await addBed({ name, polygon, surface });
          expect(r.isError, text(r)).toBeFalsy();
          const bed = r.structuredContent!.beds.find((b) => b.name === name)!;
          expect(bed.polygon).toEqual(polygon);
          expect(bed.surface).toBe(surface);
        },
      ),
      { numRuns: 15 },
    );
  });

  it('rejects a polygon with the wrong point count with the existing message', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.integer({ min: 0, max: 2 }), fc.integer({ min: 1001, max: 1010 })),
        (n) => {
          const r = validateAddBed({
            design_id: '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11',
            name: 'B',
            surface: 'mulch',
            polygon: Array.from({ length: n }, (_, i) => [i, i]),
          });
          expect(r).toEqual({
            ok: false,
            error: { field: 'polygon', message: 'Invalid polygon: must be an array of 3 to 1000 points' },
          });
        },
      ),
      { numRuns: 30 },
    );
  });

  it('rejects a malformed point with the existing indexed message', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 3 }),
        fc.constantFrom<unknown>('a', null, [1], [1, 2, 3], [1, 'x'], [Number.NaN, 1], [1, Infinity]),
        (i, bad) => {
          const polygon: unknown[] = rect(0, 0, 4, 4);
          polygon[i] = bad;
          const r = validateAddBed({
            design_id: '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11',
            name: 'B',
            surface: 'mulch',
            polygon,
          });
          expect(r).toEqual({
            ok: false,
            error: {
              field: 'polygon',
              message: `Invalid polygon[${i}]: must be a pair of finite numbers [x, y]`,
            },
          });
        },
      ),
      { numRuns: 40 },
    );
  });

  it('non-array polygon gives the polygon-count error from the validator', () => {
    for (const polygon of [undefined, null, 'x', 5, {}]) {
      const r = validateAddBed({
        design_id: '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11',
        name: 'B',
        surface: 'mulch',
        polygon,
      });
      expect(r).toEqual({
        ok: false,
        error: { field: 'polygon', message: 'Invalid polygon: must be an array of 3 to 1000 points' },
      });
    }
  });

  it('bad surface and bad name keep their messages', async () => {
    const s = await addBed({ name: 'B', polygon: rect(1, 1, 3, 3), surface: 'lawn' });
    expect(s.isError).toBe(true);
    expect(text(s)).toBe('Invalid surface: must be one of mulch, gravel');
    const n = await addBed({ name: '', polygon: rect(1, 1, 3, 3), surface: 'mulch' });
    expect(n.isError).toBe(true);
    expect(text(n)).toBe('Invalid name: must be a string of 1 to 100 characters');
  });

  it('rejects a bed outside the lot and saves nothing', async () => {
    await fc.assert(
      fc.asyncProperty(fc.integer({ min: 25, max: 60 }), async (x) => {
        const r = await addBed({ name: 'Out', polygon: rect(x, 1, x + 2, 3), surface: 'mulch' });
        expect(r.isError).toBe(true);
        const g = (await client.callTool({ name: 'get_design', arguments: { design_id: designId } })) as Res;
        expect(g.structuredContent!.beds.find((b) => b.name === 'Out')).toBeUndefined();
      }),
      { numRuns: 10 },
    );
  });
});
