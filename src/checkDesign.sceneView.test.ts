/**
 * Task 1.1: failing tests for the additive check_design fields used by the 3D view.
 * They stay red until task 1.2 adds `structureHeights`, `sceneSun`, `windowViews`
 * and per-plant `matureSpread` / `matureHeight`.
 *
 * Feature: plan-3d-view
 * **Validates: Requirements 10.1, 10.2, 10.3, 10.4, 10.5, 10.6, 10.8, 10.9, 10.10, 10.11, 10.15, 10.16, 10.17**
 */
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { checkDesign } from './checkDesign.js';
import { checkDesignOutput } from './outputSchemas.js';
import type { Category, Plant, PlantCatalogue } from './plants/types.js';
import { resolveHeight } from './structureHeight.js';
import { compassToPage } from './sun/pageDirection.js';
import type { Design, Facing, Point, Structure, Window } from './types.js';

const YEAR = 2025;
const CheckResultSchema = z.object(checkDesignOutput);

// The new fields are not on the CheckResult type yet; read them through a loose view.
interface SceneEntry {
  altitudeDeg: number;
  pageAngleDeg: number;
  sunUp: boolean;
}
interface NewFields {
  structureHeights?: Record<string, number>;
  sceneSun?: { summer: SceneEntry; winter: SceneEntry };
  windowViews?: Record<string, number>;
  plants: Record<string, { matureSpread?: number; matureHeight?: number }>;
}
const fields = (r: unknown): NewFields => r as NewFields;

const FACING_BEARING: Record<Facing, number> = {
  north: 0,
  north_east: 45,
  east: 90,
  south_east: 135,
  south: 180,
  south_west: 225,
  west: 270,
  north_west: 315,
};

const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

function plant(id: string, matureSpread: number, matureHeight: number): Plant {
  return {
    id,
    commonName: `Common ${id}`,
    botanicalName: `Botanica ${id}`,
    category: 'herb' as Category,
    form: 'herb',
    sun: 'full',
    matureSpread,
    matureHeight,
    water: 'low',
    edible: false,
    toxicToPets: { status: 'non_toxic', note: 'n', checkedAgainst: 'ASPCA', checkedOn: '2025-01-31' },
    possumFavourite: false,
    brisbaneNotes: '',
    sources: [],
    verified: true,
    tags: [],
  };
}

const PLANTS = [plant('basil', 0.4, 0.6), plant('lemon', 2.5, 3.2)];
const catalogue: PlantCatalogue = {
  getPlant: (id) => PLANTS.find((p) => p.id === id),
  searchPlants: () => PLANTS,
};

const st = (id: string, type: Structure['type'], polygon: Point[], extra: Partial<Structure> = {}): Structure => ({
  id,
  name: id,
  type,
  polygon,
  ...extra,
});
const win = (id: string, structureId: string, facing: Facing): Window => ({
  id,
  name: id,
  structureId,
  position: [5, 5],
  facing,
});

function design(over: Partial<Design> = {}): Design {
  return {
    id: 'd1',
    name: 'D',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 30, 30),
    structures: [],
    beds: [],
    plantPlacements: [],
    ...over,
  };
}

const designs: Design[] = [
  // 1. House with an explicit height, a default-height shed, a zero-height patio, two windows.
  design({
    id: 'a',
    northAngle: 0,
    structures: [
      st('house1', 'house', rect(5, 5, 15, 12), { height: 6.5 }),
      st('shed1', 'shed', rect(20, 20, 23, 23)),
      st('patio1', 'patio', rect(5, 13, 10, 16)),
    ],
    windows: [win('w1', 'house1', 'north'), win('w2', 'house1', 'south_west')],
    beds: [{ id: 'bed1', name: 'Bed', polygon: rect(18, 2, 26, 6), surface: 'mulch' }],
    plantPlacements: [
      { id: 'p1', plantId: 'basil', bedId: 'bed1', position: [20, 4], spread: 0.4 },
      { id: 'p2', plantId: 'lemon', bedId: 'bed1', position: [24, 4], spread: 2 },
    ],
  }),
  // 2. Rotated lot, a different facing set, a pool.
  design({
    id: 'b',
    northAngle: 90,
    structures: [st('house2', 'house', rect(8, 8, 18, 16)), st('pool1', 'pool', rect(20, 5, 26, 10))],
    windows: [win('w3', 'house2', 'east'), win('w4', 'house2', 'north_west'), win('w5', 'house2', 'south_east')],
  }),
  // 3. No windows, no structures.
  design({ id: 'c', northAngle: 200 }),
];

describe('check_design scene-view fields', () => {
  it.each(designs.map((d) => [d.id, d] as const))('design %s: structureHeights has one resolveHeight entry per structure', (_id, d) => {
    const heights = fields(checkDesign(d, catalogue, YEAR)).structureHeights;
    expect(heights).toBeDefined();
    expect(Object.keys(heights!).sort()).toEqual(d.structures.map((s) => s.id).sort());
    for (const s of d.structures) expect(heights![s.id]).toBe(resolveHeight(s));
  });

  it.each(designs.map((d) => [d.id, d] as const))('design %s: sceneSun has summer and winter entries', (_id, d) => {
    const sun = fields(checkDesign(d, catalogue, YEAR)).sceneSun;
    expect(sun).toBeDefined();
    for (const season of ['summer', 'winter'] as const) {
      const e = sun![season];
      expect(typeof e.altitudeDeg).toBe('number');
      expect(Number.isFinite(e.altitudeDeg)).toBe(true);
      expect(e.pageAngleDeg).toBeGreaterThanOrEqual(0);
      expect(e.pageAngleDeg).toBeLessThan(360);
      expect(e.sunUp).toBe(e.altitudeDeg > 0);
    }
  });

  it('summer sun is higher than winter sun in Brisbane', () => {
    const sun = fields(checkDesign(designs[0]!, catalogue, YEAR)).sceneSun;
    expect(sun).toBeDefined();
    expect(sun!.summer.altitudeDeg).toBeGreaterThan(sun!.winter.altitudeDeg);
  });

  it.each(designs.map((d) => [d.id, d] as const))('design %s: windowViews has one facing-bearing entry per window', (_id, d) => {
    const views = fields(checkDesign(d, catalogue, YEAR)).windowViews;
    expect(views).toBeDefined();
    const windows = d.windows ?? [];
    expect(Object.keys(views!).sort()).toEqual(windows.map((w) => w.id).sort());
    for (const w of windows) {
      expect(views![w.id]).toBeCloseTo(compassToPage(FACING_BEARING[w.facing], d.northAngle), 9);
    }
  });

  it('plants entries carry matureSpread and matureHeight from the catalogue', () => {
    const plants = fields(checkDesign(designs[0]!, catalogue, YEAR)).plants;
    expect(plants.basil).toMatchObject({ matureSpread: 0.4, matureHeight: 0.6 });
    expect(plants.lemon).toMatchObject({ matureSpread: 2.5, matureHeight: 3.2 });
  });
});

describe('CheckResultSchema scene-view fields', () => {
  it('accepts a result with the new fields', () => {
    const result = checkDesign(designs[0]!, catalogue, YEAR);
    // Guard: the new fields must actually be present, otherwise this only repeats the "without" case.
    expect(fields(result).structureHeights).toBeDefined();
    expect(CheckResultSchema.safeParse(result).success).toBe(true);
  });

  it('accepts a result without the new fields', () => {
    const result = { ...checkDesign(designs[0]!, catalogue, YEAR) } as Record<string, unknown>;
    delete result.structureHeights;
    delete result.sceneSun;
    delete result.windowViews;
    const plants = result.plants as Record<string, Record<string, unknown>>;
    result.plants = Object.fromEntries(
      Object.entries(plants).map(([k, v]) => {
        const { matureSpread: _s, matureHeight: _h, ...rest } = v;
        return [k, rest];
      }),
    );
    expect(CheckResultSchema.safeParse(result).success).toBe(true);
  });
});
