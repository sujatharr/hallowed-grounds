/**
 * Preservation tests for the single form of find_spot (designer-efficiency task 1.1).
 * Written before the batch change; they must pass on the unchanged code and keep passing after it.
 *
 * Feature: designer-efficiency
 * **Validates: Requirements 2.14, 6.1, 6.2**
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findSpot, parseFindSpotArgs } from './findSpot.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const EMPTY_ID = '1f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a01';
const BUSY_ID = '2f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a02';

const box = (x0: number, y0: number, x1: number, y1: number): Array<[number, number]> => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** A 6 x 4 m lot with nothing on it: every cell has the same sun, so ranking is by position only. */
const emptyLot = (): Design =>
  ({
    id: EMPTY_ID,
    name: 'Empty lot',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: box(0, 0, 6, 4),
    structures: [],
    beds: [],
    plantPlacements: [],
    hasPets: false,
  }) as unknown as Design;

/** A 12 x 12 m lot with a tall house on the top side and two areas. */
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

describe('find_spot single form is unchanged', () => {
  let dir: string;
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-findspot-pres-'));
    await writeFile(path.join(dir, `${EMPTY_ID}.json`), JSON.stringify(emptyLot(), null, 2));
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
    await rm(dir, { recursive: true, force: true });
  });

  const call = (args: Record<string, unknown>) => client.callTool({ name: 'find_spot', arguments: args }) as Promise<Res>;

  /** What the tool returned before the batch change: the output of findSpot itself, in this shape. */
  function legacy(design: Design, args: Record<string, unknown>): Record<string, unknown> {
    const parsed = parseFindSpotArgs(args);
    if (!parsed.ok) throw new Error(parsed.message);
    const found = findSpot(design, parsed.input, new Date().getFullYear());
    if (!found.ok) throw new Error(found.message);
    return { candidates: found.candidates, ...(found.reason !== undefined ? { reason: found.reason } : {}) };
  }

  it('gives literal candidates on an empty lot (ranking by position only)', async () => {
    const r = await call({ design_id: EMPTY_ID, width: 2, depth: 2 });
    expect(r.isError).toBeFalsy();
    const out = r.structuredContent!;
    expect(Object.keys(out)).toEqual(['candidates']);
    const c = out.candidates as Array<Record<string, unknown>>;
    expect(c.map(({ x, y, width, depth, rotation, distanceToNear }) => ({ x, y, width, depth, rotation, distanceToNear }))).toEqual([
      { x: 0, y: 0, width: 2, depth: 2, rotation: 0, distanceToNear: null },
      { x: 2, y: 0, width: 2, depth: 2, rotation: 0, distanceToNear: null },
      { x: 4, y: 0, width: 2, depth: 2, rotation: 0, distanceToNear: null },
    ]);
    for (const k of c) {
      expect(Object.keys(k)).toEqual(
        expect.arrayContaining(['x', 'y', 'width', 'depth', 'rotation', 'meanWinterHours', 'meanSummerHours', 'distanceToNear']),
      );
      expect(Object.keys(k)).toHaveLength(8);
    }
    expect(JSON.parse(r.content![0]!.text!)).toEqual(out);
  });

  it('honours limit on an empty lot', async () => {
    const r = await call({ design_id: EMPTY_ID, width: 2, depth: 2, limit: 1 });
    const c = r.structuredContent!.candidates as Array<{ x: number; y: number }>;
    expect(c.map((k) => [k.x, k.y])).toEqual([[0, 0]]);
  });

  it('gives an empty list with the exact reason when nothing fits', async () => {
    const r = await call({ design_id: EMPTY_ID, width: 20, depth: 20 });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toEqual({
      candidates: [],
      reason: 'No 20 m by 20 m spot is free of structures, beds, kept items and the pool clear zone.',
    });
  });

  it('matches findSpot for plain, area, near_id, minimums and limit inputs on a busy lot', async () => {
    const inputs: Record<string, unknown>[] = [
      { width: 3, depth: 2 },
      { width: 2, depth: 2, area: 'left_side' },
      { width: 2, depth: 2, area: 'a-right', limit: 2 },
      { width: 2, depth: 2, near_id: 'House' },
      { width: 2, depth: 2, min_winter_hours: 2, min_summer_hours: 4 },
      { width: 2, depth: 2, min_winter_hours: 99 },
      { width: 3, depth: 3, near_id: 'a-left', limit: 5 },
      { width: 11, depth: 8 },
    ];
    for (const input of inputs) {
      const r = await call({ design_id: BUSY_ID, ...input });
      expect(r.isError, JSON.stringify(input)).toBeFalsy();
      expect(r.structuredContent, JSON.stringify(input)).toEqual(legacy(busyLot(), input));
    }
  });

  it('keeps the existing error messages and codes', async () => {
    const cases: Array<[Record<string, unknown>, string | undefined, RegExp]> = [
      [{ width: -1, depth: 2 }, 'invalid_input', /^width must be a number greater than 0\.$/],
      [{ width: 2, depth: 0 }, 'invalid_input', /^depth must be a number greater than 0\.$/],
      [{ width: 2, depth: 2, limit: 0 }, 'invalid_input', /^limit must be a whole number of 1 or more\.$/],
      [{ width: 2, depth: 2, area: 'nowhere' }, 'unknown_area', /^No area "nowhere" in this design\./],
      [{ width: 2, depth: 2, near_id: 'nothing' }, 'unknown_near', /^No structure, window or area "nothing" in this design\./],
    ];
    for (const [extra, code, pattern] of cases) {
      const r = await call({ design_id: BUSY_ID, ...extra });
      expect(r.isError, JSON.stringify(extra)).toBe(true);
      expect(r._meta?.code, JSON.stringify(extra)).toBe(code);
      expect(r.content![0]!.text, JSON.stringify(extra)).toMatch(pattern);
    }
  });

  it('property: for random valid inputs the tool output equals findSpot output', async () => {
    const size = fc.integer({ min: 2, max: 8 }).map((n) => n / 2);
    const near = fc.constantFrom<string | undefined>(undefined, 'House', 'a-left');
    const area = fc.constantFrom<string | undefined>(undefined, 'left_side', 'a-right');
    await fc.assert(
      fc.asyncProperty(size, size, fc.integer({ min: 1, max: 4 }), near, area, async (width, depth, limit, nearId, areaId) => {
        const input: Record<string, unknown> = { width, depth, limit };
        if (nearId !== undefined) input.near_id = nearId;
        if (areaId !== undefined) input.area = areaId;
        const r = await call({ design_id: BUSY_ID, ...input });
        expect(r.isError).toBeFalsy();
        expect(r.structuredContent).toEqual(legacy(busyLot(), input));
      }),
      { numRuns: 20 },
    );
  });
});
