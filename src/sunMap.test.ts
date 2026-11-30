// Task 10.1 (designer): failing-first tests for the sun map (pure function and the get_sun_map tool).
// Expected to fail until task 10.2 adds src/sunMap.ts and registers get_sun_map.
// Assumed signature (task 10.2): getSunMap(design, season, cellSize, year = current year) => SunMap,
// where each cell's x and y are the cell CENTRE in metres. Summer is 21 December and winter is
// 21 June (the first and third entries of defaultAnalysisDates), as checkDesign uses.
// Requirements: 2.1 to 2.6, 2.11, 2.12, 9.15.
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import { getSunMap } from './sunMap.js';
import type { SunMapCell } from './sunMap.js';
import { bedSunHours } from './sun/sunHours.js';
import { locationForPostcode } from './sun/location.js';
import { defaultAnalysisDates, sampleSunDay } from './sun/sunPosition.js';
import type { Design, Point, Structure } from './types.js';

const ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const MISSING_ID = '8b1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a33';
const YEAR = new Date().getFullYear();
const TOL = 1e-6;

const square = (x: number, y: number, s: number): Point[] => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];
const rect = (x: number, y: number, w: number, d: number): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + d],
  [x, y + d],
];

const structure = (id: string, type: string, polygon: Point[], extra: Record<string, unknown> = {}): Structure =>
  ({ id, name: id, type, polygon, ...extra }) as unknown as Structure;

const inRect = (c: { x: number; y: number }, x: number, y: number, w: number, d: number) =>
  c.x >= x && c.x < x + w && c.y >= y && c.y < y + d;

const dateFor = (season: 'winter' | 'summer') => {
  const [summer, , winter] = defaultAnalysisDates(YEAR);
  return season === 'summer' ? summer! : winter!;
};

const dayLength = (season: 'winter' | 'summer') =>
  sampleSunDay(locationForPostcode('4000'), dateFor(season)).filter((s) => s.sunUp).length * 0.5;

// A 20 m by 20 m lot. Solid: house, garage, shed, pool. Permeable: lawn, patio, deck, path, gazebo.
const SOLID = {
  house: rect(8, 12, 6, 5),
  garage: rect(15, 12, 4, 5),
  shed: rect(1, 1, 3, 3),
  pool: rect(8, 2, 5, 4),
};
const baseStructures = (): Structure[] => [
  structure('house', 'house', SOLID.house, { height: 5 }),
  structure('garage', 'garage', SOLID.garage, { height: 3 }),
  structure('shed', 'shed', SOLID.shed, { height: 2.5 }),
  structure('pool', 'pool', SOLID.pool),
  structure('lawn', 'lawn', rect(0, 6, 6, 5)),
  structure('patio', 'patio', rect(14, 2, 4, 3)),
  structure('deck', 'deck', rect(0, 14, 4, 4)),
  structure('path', 'path', rect(6.5, 6, 1, 5)),
  structure('gazebo', 'gazebo', rect(16, 7, 3, 3), { height: 2.8 }),
];

const makeDesign = (structures: Structure[] = baseStructures()): Design =>
  ({
    id: ID,
    name: 'Sun',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: square(0, 0, 20),
    structures,
    beds: [],
    plantPlacements: [],
    trees: [
      {
        id: 'palm1',
        name: 'Palm',
        position: [10, 9],
        height: 6,
        spread: 3,
        kind: 'palm',
        castsShade: true,
      },
    ],
    areas: [
      { id: 'a1', name: 'west', x: 0, y: 6, width: 8, depth: 8 },
      { id: 'a2', name: 'east', x: 12, y: 0, width: 8, depth: 12 },
    ],
    hasPets: false,
  }) as unknown as Design;

const inSolid = (c: { x: number; y: number }) =>
  Object.values(SOLID).some((p) => inRect(c, p[0]![0], p[0]![1], p[1]![0] - p[0]![0], p[2]![1] - p[1]![1]));

describe('getSunMap cells', () => {
  for (const season of ['summer', 'winter'] as const) {
    it(`lies inside the lot and outside every solid footprint (${season})`, () => {
      const map = getSunMap(makeDesign(), season, 1, YEAR);
      expect(map.cellSize).toBe(1);
      expect(map.cells.length).toBeGreaterThan(0);
      for (const c of map.cells) {
        expect(c.x).toBeGreaterThan(0);
        expect(c.x).toBeLessThan(20);
        expect(c.y).toBeGreaterThan(0);
        expect(c.y).toBeLessThan(20);
        expect(inSolid(c), `cell ${c.x},${c.y} is inside a solid footprint`).toBe(false);
      }
      // 400 centres in the lot, minus 30 house + 20 garage + 9 shed + 20 pool.
      expect(map.cells).toHaveLength(400 - 30 - 20 - 9 - 20);
    });
  }

  it('includes cells in a lawn, patio, deck, path and under a gazebo', () => {
    const map = getSunMap(makeDesign(), 'summer', 1, YEAR);
    const has = (x: number, y: number, w: number, d: number) => map.cells.some((c) => inRect(c, x, y, w, d));
    expect(has(0, 6, 6, 5), 'lawn').toBe(true);
    expect(has(14, 2, 4, 3), 'patio').toBe(true);
    expect(has(0, 14, 4, 4), 'deck').toBe(true);
    expect(has(6.5, 6, 1, 5), 'path').toBe(true);
    expect(has(16, 7, 3, 3), 'gazebo').toBe(true);
  });

  it('honours the cell size', () => {
    const map = getSunMap(makeDesign([]), 'summer', 2, YEAR);
    expect(map.cellSize).toBe(2);
    expect(map.cells).toHaveLength(100);
    expect(map.cells.some((c) => c.x === 1 && c.y === 1)).toBe(true);
  });

  it('includes cells under a louvred roof, shaded when closed and unshaded when open', () => {
    const roofAt = (louvreState: 'open' | 'closed') =>
      makeDesign([structure('roof', 'louvred_roof', rect(10, 10, 4, 4), { height: 3, louvreState })]);
    const at = (cells: SunMapCell[]) => cells.find((c) => c.x === 11.5 && c.y === 11.5);
    const open = getSunMap(roofAt('open'), 'summer', 1, YEAR);
    const closed = getSunMap(roofAt('closed'), 'summer', 1, YEAR);
    const none = getSunMap(makeDesign([]), 'summer', 1, YEAR);
    expect(open.cells).toHaveLength(400);
    expect(closed.cells).toHaveLength(400);
    expect(at(open.cells)).toBeDefined();
    expect(at(closed.cells)).toBeDefined();
    // Open louvres cast no shade: identical to a lot with no roof at all.
    expect(at(open.cells)!.hours).toBeCloseTo(at(none.cells)!.hours, 6);
    expect(at(closed.cells)!.hours).toBeLessThan(at(open.cells)!.hours);
  });
});

describe('getSunMap hours', () => {
  it('gives a cell centred in a bed the same hours as bedSunHours for that point and season', () => {
    const design = makeDesign();
    for (const season of ['summer', 'winter'] as const) {
      const map = getSunMap(design, season, 1, YEAR);
      const sample = map.cells.filter((_, i) => i % 41 === 0);
      expect(sample.length).toBeGreaterThan(5);
      for (const c of sample) {
        // A bed polygon collapsed to one point samples exactly that point.
        const p: Point = [c.x, c.y];
        expect(c.hours).toBeCloseTo(bedSunHours([p, p, p], undefined, design, dateFor(season)), 6);
      }
    }
  });

  it('keeps every cell between 0 and the day length of the season', () => {
    for (const season of ['summer', 'winter'] as const) {
      const map = getSunMap(makeDesign(), season, 0.5, YEAR);
      for (const c of map.cells) {
        expect(c.hours).toBeGreaterThanOrEqual(0);
        expect(c.hours).toBeLessThanOrEqual(dayLength(season) + TOL);
      }
    }
  });

  it('gives more summer than winter sun in an open spot of the lot', () => {
    const open = (season: 'winter' | 'summer') =>
      getSunMap(makeDesign([]), season, 2, YEAR).cells.find((c) => c.x === 1 && c.y === 1)!.hours;
    expect(open('summer')).toBeGreaterThan(open('winter'));
  });
});

describe('getSunMap area summaries', () => {
  const design = makeDesign();
  const areaBoxes: Record<string, [number, number, number, number]> = {
    west: [0, 6, 8, 8],
    east: [12, 0, 8, 12],
  };

  it('reports min, mean, max, sunniestCell and shadiestCell for each area', () => {
    for (const season of ['summer', 'winter'] as const) {
      const map = getSunMap(design, season, 1, YEAR);
      expect(map.areas.map((a) => a.area).sort()).toEqual(['east', 'west']);
      for (const summary of map.areas) {
        const [x, y, w, d] = areaBoxes[summary.area]!;
        const inside = map.cells.filter((c) => inRect(c, x, y, w, d));
        expect(inside.length).toBeGreaterThan(0);
        const hours = inside.map((c) => c.hours);
        const mean = hours.reduce((s, h) => s + h, 0) / hours.length;
        expect(summary.min).toBeCloseTo(Math.min(...hours), 6);
        expect(summary.max).toBeCloseTo(Math.max(...hours), 6);
        expect(summary.mean).toBeCloseTo(mean, 6);
        expect(summary.min).toBeLessThanOrEqual(summary.mean + TOL);
        expect(summary.mean).toBeLessThanOrEqual(summary.max + TOL);
        expect(summary.sunniestCell.hours).toBeCloseTo(summary.max, 6);
        expect(summary.shadiestCell.hours).toBeCloseTo(summary.min, 6);
        expect(inside).toContainEqual(summary.sunniestCell);
        expect(inside).toContainEqual(summary.shadiestCell);
      }
    }
  });

  it('returns no area summaries when the design has no areas', () => {
    const d = { ...makeDesign(), areas: [] } as Design;
    expect(getSunMap(d, 'summer', 1, YEAR).areas).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
// get_sun_map tool, through the real SDK client over an in-memory transport.

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
  _meta?: Record<string, unknown>;
};

describe('get_sun_map tool', () => {
  let dir: string;
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-sunmap-'));
    await writeFile(path.join(dir, `${ID}.json`), JSON.stringify(makeDesign(), null, 2));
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
    await rm(dir, { recursive: true, force: true });
  });

  const call = (args: Record<string, unknown>) =>
    client.callTool({ name: 'get_sun_map', arguments: args }) as Promise<Res>;
  const text = (r: Res) => r.content?.[0]?.text ?? '';

  it('is listed read-only with a description and an output schema', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'get_sun_map');
    expect(tool, 'get_sun_map is not registered').toBeDefined();
    expect(tool!.description ?? '').not.toBe('');
    expect(tool!.outputSchema).toBeDefined();
    expect(tool!.annotations?.readOnlyHint).toBe(true);
  });

  it('defaults cell to 1 and returns the grid and area summaries', async () => {
    const r = await call({ design_id: ID, season: 'summer' });
    expect(r.isError, text(r)).toBeFalsy();
    expect(r.structuredContent?.cellSize).toBe(1);
    expect(r.structuredContent?.cells).toHaveLength(321);
    expect(r.structuredContent?.areas).toHaveLength(2);
  });

  it('accepts the cell limits 0.5 and 2', async () => {
    const small = await call({ design_id: ID, season: 'winter', cell: 2 });
    expect(small.isError, text(small)).toBeFalsy();
    expect(small.structuredContent?.cellSize).toBe(2);
    const fine = await call({ design_id: ID, season: 'winter', cell: 0.5 });
    expect(fine.isError, text(fine)).toBeFalsy();
    expect(fine.structuredContent?.cellSize).toBe(0.5);
  });

  it.each([0.49, 0.1, 0, -1, 2.01, 5])('rejects cell %s and states the allowed range', async (cell) => {
    const r = await call({ design_id: ID, season: 'summer', cell });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/0\.5/);
    expect(text(r)).toMatch(/\b2\b/);
  });

  it.each(['spring', '', 7])('rejects season %j', async (season) => {
    const r = await call({ design_id: ID, season });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/season/);
  });

  it('returns design_not_found for an unknown design id', async () => {
    const r = await call({ design_id: MISSING_ID, season: 'summer' });
    expect(r.isError).toBe(true);
    expect(r._meta?.code).toBe('design_not_found');
  });
});
