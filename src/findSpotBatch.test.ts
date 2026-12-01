/**
 * Tests for find_spot in batches (designer-efficiency task 3).
 *
 * Feature: designer-efficiency
 * **Validates: Requirements 2.1 to 2.13, 2.15, 6.1**
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const BUSY_ID = '5f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a05';

const box = (x0: number, y0: number, x1: number, y1: number): Array<[number, number]> => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** A 12 x 12 m lot with a tall house on the top side (y 9 to 12) and two areas. */
const busyLot = (): Design =>
  ({
    id: BUSY_ID,
    name: 'Busy lot',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: box(0, 0, 12, 12),
    structures: [{ id: 'house', name: 'House', type: 'house', polygon: box(0, 9, 12, 12), height: 8 }],
    beds: [],
    plantPlacements: [],
    areas: [
      { id: 'a-left', name: 'left_side', x: 0, y: 0, width: 4, depth: 9 },
      { id: 'a-right', name: 'right_side', x: 8, y: 0, width: 4, depth: 9 },
    ],
    hasPets: false,
  }) as unknown as Design;

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
  _meta?: Record<string, unknown>;
};

interface Cand {
  x: number;
  y: number;
  width: number;
  depth: number;
}
interface Entry {
  label: string;
  candidates: Cand[];
  reason?: string;
  kept_clear_of: string[];
}

const overlaps = (a: Cand, b: Cand): boolean =>
  a.x < b.x + b.width - 1e-6 && a.x + a.width > b.x + 1e-6 && a.y < b.y + b.depth - 1e-6 && a.y + a.depth > b.y + 1e-6;

describe('find_spot batch form', () => {
  let dir: string;
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-findspot-batch-'));
    await writeFile(path.join(dir, `${BUSY_ID}.json`), JSON.stringify(busyLot(), null, 2));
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

  afterAll(async () => {
    await closeAll();
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  const call = (args: Record<string, unknown>) => client.callTool({ name: 'find_spot', arguments: args }) as Promise<Res>;
  const batch = (requests: unknown) => call({ design_id: BUSY_ID, requests });
  const text = (r: Res) => r.content?.[0]?.text ?? '';
  const results = (r: Res) => (r.structuredContent!.results as Entry[]);

  it('returns results per label, in request order', async () => {
    const r = await batch([
      { label: 'Patio', width: 4, depth: 3 },
      { label: 'Herb bed', width: 2, depth: 1, limit: 2 },
      { label: 'Lawn', width: 3, depth: 3, area: 'left_side' },
    ]);
    expect(r.isError, text(r)).toBeFalsy();
    expect(Object.keys(r.structuredContent!)).toEqual(['results']);
    const out = results(r);
    expect(out.map((e) => e.label)).toEqual(['Patio', 'Herb bed', 'Lawn']);
    expect(out[0]!.candidates.length).toBeLessThanOrEqual(3);
    expect(out[1]!.candidates.length).toBeLessThanOrEqual(2);
    for (const e of out) {
      for (const c of e.candidates) {
        expect(Object.keys(c)).toHaveLength(8);
      }
    }
    expect(JSON.parse(text(r))).toEqual(r.structuredContent);
  });

  it('keeps later requests clear of the first candidate of earlier requests and says so', async () => {
    const r = await batch([
      { label: 'A', width: 3, depth: 3 },
      { label: 'B', width: 3, depth: 3 },
      { label: 'C', width: 3, depth: 3 },
    ]);
    expect(r.isError, text(r)).toBeFalsy();
    const [a, b, c] = results(r);
    expect(a!.kept_clear_of).toEqual([]);
    expect(b!.kept_clear_of).toEqual(['A']);
    expect(c!.kept_clear_of).toEqual(['A', 'B']);
    expect(overlaps(a!.candidates[0]!, b!.candidates[0]!)).toBe(false);
    for (const cand of b!.candidates) expect(overlaps(a!.candidates[0]!, cand)).toBe(false);
    for (const cand of c!.candidates) {
      expect(overlaps(a!.candidates[0]!, cand)).toBe(false);
      expect(overlaps(b!.candidates[0]!, cand)).toBe(false);
    }
  });

  it('lets a later request use space that an earlier request only listed as an alternative', async () => {
    const single = (await call({ design_id: BUSY_ID, width: 3, depth: 3, limit: 3 })).structuredContent!.candidates as Cand[];
    const r = await batch([
      { label: 'A', width: 3, depth: 3, limit: 3 },
      { label: 'B', width: 3, depth: 3, limit: 1 },
    ]);
    const [a, b] = results(r);
    // A's list equals the single-form list, and B is not moved off A's second and third options.
    expect(a!.candidates).toEqual(single);
    expect(overlaps(a!.candidates[0]!, b!.candidates[0]!)).toBe(false);
  });

  it('a batch of one gives the same candidates as the single form', async () => {
    const input = { width: 2, depth: 2, near_id: 'House', limit: 4 };
    const one = await call({ design_id: BUSY_ID, ...input });
    const r = await batch([{ label: 'Only', ...input }]);
    expect(results(r)).toHaveLength(1);
    expect(results(r)[0]!.candidates).toEqual(one.structuredContent!.candidates);
    expect(results(r)[0]!.kept_clear_of).toEqual([]);
  });

  it('keeps an empty result with its label and does not block later requests', async () => {
    const r = await batch([
      { label: 'Too big', width: 20, depth: 20 },
      { label: 'Fits', width: 2, depth: 2 },
    ]);
    expect(r.isError, text(r)).toBeFalsy();
    const [big, fits] = results(r);
    expect(big!.label).toBe('Too big');
    expect(big!.candidates).toEqual([]);
    expect(big!.reason).toBe('No 20 m by 20 m spot is free of structures, beds, kept items and the pool clear zone.');
    expect(big!.kept_clear_of).toEqual([]);
    expect(fits!.candidates.length).toBeGreaterThan(0);
    expect(fits!.kept_clear_of).toEqual([]);
  });

  it('accepts 1 and 10 entries', async () => {
    const one = await batch([{ label: 'x', width: 1, depth: 1 }]);
    expect(one.isError, text(one)).toBeFalsy();
    const ten = await batch(Array.from({ length: 10 }, (_, i) => ({ label: `L${i}`, width: 1, depth: 1, limit: 1 })));
    expect(ten.isError, text(ten)).toBeFalsy();
    expect(results(ten).map((e) => e.label)).toEqual(Array.from({ length: 10 }, (_, i) => `L${i}`));
  });

  it('rejects 0 and 11 entries, naming requests and the range', async () => {
    for (const requests of [[], Array.from({ length: 11 }, (_, i) => ({ label: `L${i}`, width: 1, depth: 1 }))]) {
      const r = await batch(requests);
      expect(r.isError).toBe(true);
      expect(text(r)).toBe('requests must be a list of 1 to 10 entries.');
      expect(r._meta?.code).toBe('invalid_input');
    }
    const notAList = await batch('nope');
    expect(notAList.isError).toBe(true);
    expect(text(notAList)).toContain('requests');
  });

  it('names the entry and field of an invalid value', async () => {
    const cases: Array<[unknown[], string]> = [
      [[{ label: 'a', width: 2, depth: 2 }, { label: 'b', width: -1, depth: 2 }], 'requests[1].width'],
      [[{ label: 'a', width: 2, depth: 0 }], 'requests[0].depth'],
      [[{ label: 'a', width: 2, depth: 2, limit: 0 }], 'requests[0].limit'],
      [[{ label: 'a', width: 2, depth: 2, min_winter_hours: -1 }], 'requests[0].min_winter_hours'],
      [[{ label: 'a', width: 2, depth: 2 }, { label: 'b', width: 2, depth: 2, area: '' }], 'requests[1].area'],
      [[{ width: 2, depth: 2 }], 'requests[0].label'],
      [[{ label: '', width: 2, depth: 2 }], 'requests[0].label'],
      [[{ label: 'a', width: 2, depth: 2 }, { label: 'a', width: 1, depth: 1 }], 'requests[1].label'],
      [[{ label: 'a', width: 2, depth: 2 }, 7], 'requests[1]'],
    ];
    for (const [requests, field] of cases) {
      const r = await batch(requests);
      expect(r.isError, field).toBe(true);
      expect(text(r), field).toContain(field);
      expect(r._meta?.code, field).toBe('invalid_input');
    }
  });

  it('rejects a mix of the batch and single forms, naming the single field', async () => {
    for (const extra of [{ width: 2 }, { depth: 2 }, { area: 'left_side' }, { near_id: 'House' }, { limit: 2 }, { min_summer_hours: 1 }]) {
      const r = await call({ design_id: BUSY_ID, requests: [{ label: 'a', width: 2, depth: 2 }], ...extra });
      expect(r.isError, JSON.stringify(extra)).toBe(true);
      expect(text(r)).toContain(Object.keys(extra)[0]!);
      expect(text(r)).toContain('requests');
    }
  });

  it('fails the whole call with the index when an area or near_id is unknown', async () => {
    const area = await batch([
      { label: 'a', width: 2, depth: 2 },
      { label: 'b', width: 2, depth: 2, area: 'nowhere' },
    ]);
    expect(area.isError).toBe(true);
    expect(area._meta?.code).toBe('unknown_area');
    expect(text(area)).toContain('requests[1]');
    expect(text(area)).toContain('No area "nowhere"');

    const near = await batch([{ label: 'a', width: 2, depth: 2, near_id: 'nothing' }]);
    expect(near.isError).toBe(true);
    expect(near._meta?.code).toBe('unknown_near');
    expect(text(near)).toContain('requests[0]');
  });

  it('property: the first candidates of a batch never overlap, lie inside the free lot, and kept_clear_of is exact', async () => {
    const size = fc.integer({ min: 2, max: 6 }).map((n) => n / 2);
    const request = fc.record({
      width: size,
      depth: size,
      limit: fc.integer({ min: 1, max: 3 }),
      near: fc.constantFrom<string | undefined>(undefined, 'House', 'a-left', 'a-right'),
    });
    await fc.assert(
      fc.asyncProperty(fc.array(request, { minLength: 2, maxLength: 10 }), async (reqs) => {
        const requests = reqs.map((q, i) => ({
          label: `R${i}`,
          width: q.width,
          depth: q.depth,
          limit: q.limit,
          ...(q.near === undefined ? {} : { near_id: q.near }),
        }));
        const r = await batch(requests);
        expect(r.isError, text(r)).toBeFalsy();
        const out = results(r);
        expect(out.map((e) => e.label)).toEqual(requests.map((q) => q.label));
        const primaries: Array<{ label: string; c: Cand }> = [];
        out.forEach((e) => {
          expect(e.kept_clear_of).toEqual(primaries.map((p) => p.label));
          for (const cand of e.candidates) {
            for (const p of primaries) expect(overlaps(p.c, cand)).toBe(false);
          }
          const first = e.candidates[0];
          if (first !== undefined) {
            expect(first.x).toBeGreaterThanOrEqual(0);
            expect(first.y).toBeGreaterThanOrEqual(0);
            expect(first.x + first.width).toBeLessThanOrEqual(12);
            expect(first.y + first.depth).toBeLessThanOrEqual(9 + 1e-6); // below the house
            primaries.push({ label: e.label, c: first });
          }
        });
        for (let i = 0; i < primaries.length; i++) {
          for (let j = i + 1; j < primaries.length; j++) {
            expect(overlaps(primaries[i]!.c, primaries[j]!.c)).toBe(false);
          }
        }
      }),
      { numRuns: 20 },
    );
  }, 60_000);
});
