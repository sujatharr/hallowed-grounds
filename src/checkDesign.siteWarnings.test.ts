/**
 * Task 6.8: failing tests for the new check_design fields (tests first).
 * They stay red until task 6.9 adds `siteWarnings`, `keptItems` and the bed `area` field.
 *
 * Feature: landscape-elements
 * **Validates: Requirements 9.9, 9.10, 10.9, 10.10, 12.1 to 12.13, 20.6, 20.9**
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import { MAX_MESSAGE_LENGTH } from './messages.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import type { Category, Plant, PlantCatalogue } from './plants/types.js';
import { DesignSchema } from './schema.js';
import type { Area, Bed, Design, PlantPlacement, Point, Structure, Tree } from './types.js';

const YEAR = 2025;
const QBCC = 'check with QBCC';

const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

function plant(id: string, matureHeight: number): Plant {
  return {
    id,
    commonName: `Common ${id}`,
    botanicalName: `Botanica ${id}`,
    category: 'herb' as Category,
    form: 'herb',
    sun: 'full',
    matureSpread: 0.5,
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

const PLANTS = [plant('short', 0.89), plant('exact', 0.9), plant('tall', 2)];
const catalogue: PlantCatalogue = {
  getPlant: (id) => PLANTS.find((p) => p.id === id),
  searchPlants: () => PLANTS,
};

function design(over: Partial<Design> = {}): Design {
  return {
    id: 'd1',
    name: 'D',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 40, 40),
    structures: [],
    beds: [],
    plantPlacements: [],
    ...over,
  };
}

const st = (id: string, name: string, type: Structure['type'], polygon: Point[], extra: Partial<Structure> = {}): Structure => ({
  id,
  name,
  type,
  polygon,
  ...extra,
});
const bed = (id: string, name: string, polygon: Point[], extra: Partial<Bed> = {}): Bed => ({
  id,
  name,
  polygon,
  surface: 'mulch',
  ...extra,
});
const placement = (id: string, plantId: string, bedId: string, position: Point, extra: Partial<PlantPlacement> = {}): PlantPlacement => ({
  id,
  plantId,
  bedId,
  position,
  spread: 0.5,
  ...extra,
});
const tree = (id: string, name: string, position: Point, spread: number, extra: Partial<Tree> = {}): Tree => ({
  id,
  name,
  position,
  height: 5,
  spread,
  kind: 'broadleaf',
  castsShade: true,
  ...extra,
});

const run = (d: Design) => checkDesign(d, catalogue, YEAR);
const warningsOf = (d: Design, kind: string) => run(d).siteWarnings.filter((w) => w.kind === kind);

// Fence line runs x 10..20, y 10..20. Climbable zone: 0.9 m outside, 0.3 m inside.
const FENCE = st('fence1', 'Pool fence', 'pool_fence', rect(10, 10, 20, 20));

describe('siteWarnings: pool_barrier', () => {
  const pool = st('pool1', 'Lap Pool', 'pool', rect(12, 12, 16, 16));

  it('warns once for a pool that no fence contains, naming the pool', () => {
    const w = warningsOf(design({ structures: [pool] }), 'pool_barrier');
    expect(w).toHaveLength(1);
    expect(w[0]!.itemId).toBe('pool1');
    expect(w[0]!.itemType).toBe('structure');
    expect(w[0]!.message).toContain('Lap Pool');
    expect(w[0]!.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
  });

  it('gives no pool_barrier when a fence fully contains the pool', () => {
    expect(warningsOf(design({ structures: [pool, FENCE] }), 'pool_barrier')).toEqual([]);
  });

  it('still warns when the fence only partly covers the pool', () => {
    const partial = st('fence2', 'Partial fence', 'pool_fence', rect(14, 10, 24, 20));
    expect(warningsOf(design({ structures: [pool, partial] }), 'pool_barrier')).toHaveLength(1);
  });
});

describe('siteWarnings: climbable_zone', () => {
  const b = bed('b1', 'Bed', rect(2, 2, 6, 6));
  const zone = (extra: Partial<Design>) => warningsOf(design({ structures: [FENCE], beds: [b], ...extra }), 'climbable_zone');

  it('counts a plant of exactly 0.9 m and skips one just below, both inside the zone', () => {
    const w = zone({
      plantPlacements: [placement('p-short', 'short', 'b1', [20.5, 15]), placement('p-exact', 'exact', 'b1', [20.5, 16])],
    });
    expect(w.map((x) => x.itemId)).toEqual(['p-exact']);
    expect(w[0]!.itemType).toBe('plant');
    expect(w[0]!.message.endsWith(QBCC)).toBe(true);
  });

  it('skips a tall plant that lies outside the zone', () => {
    expect(zone({ plantPlacements: [placement('p-far', 'tall', 'b1', [21.5, 15])] })).toEqual([]);
  });

  it('counts a plant just inside the fence line but not one 0.5 m inside', () => {
    const w = zone({
      plantPlacements: [placement('p-in', 'tall', 'b1', [19.8, 15]), placement('p-deep', 'tall', 'b1', [19.5, 15])],
    });
    expect(w.map((x) => x.itemId)).toEqual(['p-in']);
  });

  it('counts a Tree whose canopy edge is within 0.9 m, and skips a far one', () => {
    const w = zone({ trees: [tree('t-near', 'Near tree', [21, 15], 1), tree('t-far', 'Far tree', [30, 30], 1)] });
    expect(w).toHaveLength(1);
    expect(w[0]!.itemId).toBe('t-near');
    expect(w[0]!.itemType).toBe('tree');
    expect(w[0]!.message.endsWith(QBCC)).toBe(true);
  });

  it('counts a Tree by canopy: centre 1.3 m out with spread 1 is in, spread 0.2 is out', () => {
    const w = zone({ trees: [tree('t-wide', 'Wide', [21.3, 15], 1), tree('t-thin', 'Thin', [21.4, 17], 0.2)] });
    expect(w.map((x) => x.itemId)).toEqual(['t-wide']);
  });

  it('counts a Structure with height above 0 near the fence, edge to edge', () => {
    const w = zone({ structures: [FENCE, st('shed1', 'Tool shed', 'shed', rect(20.3, 12, 22, 14), { height: 2 })] });
    expect(w).toHaveLength(1);
    expect(w[0]!.itemId).toBe('shed1');
    expect(w[0]!.itemType).toBe('structure');
    expect(w[0]!.message.endsWith(QBCC)).toBe(true);
  });

  it('counts a Structure whose nearest vertex is far but whose edge is within 0.9 m', () => {
    const w = zone({ structures: [FENCE, st('long1', 'Long shed', 'shed', rect(20.8, 0, 21.5, 40), { height: 2 })] });
    expect(w.map((x) => x.itemId)).toEqual(['long1']);
  });

  it('excludes the fence itself, pools, lawns, zero-height structures and short plants', () => {
    const w = zone({
      structures: [
        FENCE,
        st('pool1', 'Pool', 'pool', rect(10.1, 12, 12, 14)),
        st('lawn1', 'Lawn', 'lawn', rect(20.5, 16, 24, 19), { height: 1 }),
        st('flat1', 'Flat patio', 'patio', rect(20.3, 12, 22, 14)),
        st('flat2', 'Zero shed', 'shed', rect(20.3, 15, 22, 17), { height: 0 }),
      ],
      plantPlacements: [placement('p-short', 'short', 'b1', [20.5, 15])],
    });
    expect(w).toEqual([]);
  });

  it('adds one warning per item and fence pair', () => {
    const fenceB = st('fence2', 'Second fence', 'pool_fence', rect(22, 10, 30, 20));
    const w = zone({ structures: [FENCE, fenceB], trees: [tree('t1', 'Between', [21, 15], 0.5)] });
    expect(w).toHaveLength(2);
    expect(w.every((x) => x.itemId === 't1')).toBe(true);
  });

  it('truncates a long name but keeps the "check with QBCC" ending within the cap', () => {
    const w = zone({ trees: [tree('t-long', 'L'.repeat(300), [21, 15], 1)] });
    expect(w).toHaveLength(1);
    expect(w[0]!.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
    expect(w[0]!.message.endsWith(QBCC)).toBe(true);
  });
});

describe('siteWarnings: lawn_shade', () => {
  // Winter shade from a 30 m wall just north of a small lawn (north is up with northAngle 0).
  const wall = st('wall', 'Tall wall', 'house', rect(0, 20, 40, 22), { height: 30 });
  const lawnPoly = rect(18, 17, 22, 19);
  const lawn = st('lawn1', 'Back lawn', 'lawn', lawnPoly);
  const winterHoursAt = (d: Design) => run(d).beds[0]!.winterHours;

  it('warns with effect wilt when winter sun is below 4 h', () => {
    // Precondition: a bed on the same spot really gets under 4 h in winter.
    expect(winterHoursAt(design({ structures: [wall], beds: [bed('probe', 'Probe', lawnPoly)] }))).toBeLessThan(4);
    const w = warningsOf(design({ structures: [wall, lawn] }), 'lawn_shade');
    expect(w).toHaveLength(1);
    expect(w[0]!.itemId).toBe('lawn1');
    expect(w[0]!.itemType).toBe('structure');
    expect(w[0]!.effect).toBe('wilt');
    expect(w[0]!.message).toContain('Back lawn');
    expect(w[0]!.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
  });

  it('gives no warning when winter sun is above 4 h', () => {
    expect(winterHoursAt(design({ beds: [bed('probe', 'Probe', lawnPoly)] }))).toBeGreaterThan(4);
    expect(warningsOf(design({ structures: [lawn] }), 'lawn_shade')).toEqual([]);
  });

  it('skips the lawn when beds cover every sample point', () => {
    const cover = bed('cover', 'Cover', rect(17, 16, 23, 20));
    expect(warningsOf(design({ structures: [wall, lawn], beds: [cover] }), 'lawn_shade')).toEqual([]);
  });

  it('skips the lawn when a non-lawn structure footprint covers every sample point', () => {
    const shed = st('shed1', 'Cover shed', 'shed', rect(17, 16, 23, 20));
    expect(warningsOf(design({ structures: [wall, lawn, shed] }), 'lawn_shade')).toEqual([]);
  });
});

describe('siteWarnings: ordering and empty case', () => {
  it('orders by kind (pool_barrier, climbable_zone, lawn_shade) then itemId', () => {
    const d = design({
      structures: [
        FENCE,
        st('wall', 'Tall wall', 'house', rect(0, 30, 40, 32), { height: 30 }),
        st('pool-b', 'Pool B', 'pool', rect(30, 2, 33, 5)),
        st('pool-a', 'Pool A', 'pool', rect(34, 2, 37, 5)),
        st('lawn-b', 'Lawn B', 'lawn', rect(18, 26, 22, 28)),
        st('lawn-a', 'Lawn A', 'lawn', rect(24, 26, 28, 28)),
        st('shed-z', 'Shed Z', 'shed', rect(20.3, 12, 22, 14), { height: 2 }),
      ],
      trees: [tree('t-a', 'Tree A', [21, 17], 1)],
    });
    const w = run(d).siteWarnings;
    expect(w.map((x) => `${x.kind}:${x.itemId}`)).toEqual([
      'pool_barrier:pool-a',
      'pool_barrier:pool-b',
      'climbable_zone:shed-z',
      'climbable_zone:t-a',
      'lawn_shade:lawn-a',
      'lawn_shade:lawn-b',
    ]);
  });

  it('returns an empty siteWarnings array when there is no pool, fence or lawn', () => {
    const d = design({ structures: [st('h', 'House', 'house', rect(5, 5, 9, 9))], beds: [bed('b', 'Bed', rect(20, 20, 24, 24))] });
    expect(run(d).siteWarnings).toEqual([]);
  });
});

describe('keptItems', () => {
  it('lists every item with keep true, with id, name and kind', () => {
    const d = design({
      structures: [st('s1', 'Kept shed', 'shed', rect(5, 5, 8, 8), { keep: true }), st('s2', 'Other shed', 'shed', rect(10, 5, 13, 8))],
      beds: [bed('b1', 'Kept bed', rect(20, 20, 24, 24), { keep: true }), bed('b2', 'Other bed', rect(26, 20, 30, 24))],
      plantPlacements: [
        placement('p1', 'tall', 'b1', [21, 21], { keep: true }),
        placement('p2', 'tall', 'b1', [23, 23], { keep: false }),
      ],
      trees: [tree('t1', 'Kept tree', [30, 30], 2, { keep: true }), tree('t2', 'Other tree', [34, 30], 2)],
    });
    const kept = [...run(d).keptItems].sort((a, b) => (a.id < b.id ? -1 : 1));
    expect(kept).toEqual([
      { id: 'b1', name: 'Kept bed', kind: 'bed' },
      { id: 'p1', name: 'Common tall', kind: 'plant' },
      { id: 's1', name: 'Kept shed', kind: 'structure' },
      { id: 't1', name: 'Kept tree', kind: 'tree' },
    ]);
  });

  it('returns an empty array when nothing is kept', () => {
    const d = design({ structures: [st('s2', 'Other shed', 'shed', rect(10, 5, 13, 8))], beds: [bed('b2', 'Bed', rect(26, 20, 30, 24))] });
    expect(run(d).keptItems).toEqual([]);
  });
});

describe('bed area lookup', () => {
  const area = (id: string, name: string, x: number, y: number, width: number, depth: number): Area => ({ id, name, x, y, width, depth });

  it('uses the first area, in order, that contains the bed centroid', () => {
    const d = design({
      beds: [bed('b1', 'Bed', rect(2, 2, 6, 6))],
      areas: [area('a0', 'Far', 30, 30, 5, 5), area('a1', 'Front yard', 0, 0, 10, 10), area('a2', 'Overlap', 0, 0, 20, 20)],
    });
    expect(run(d).beds[0]!.area).toBe('Front yard');
  });

  it('omits area when no area contains the centroid, or there are no areas', () => {
    const none = run(design({ beds: [bed('b1', 'Bed', rect(2, 2, 6, 6))], areas: [area('a0', 'Far', 30, 30, 5, 5)] }));
    expect('area' in none.beds[0]!).toBe(false);
    const noAreas = run(design({ beds: [bed('b1', 'Bed', rect(2, 2, 6, 6))] }));
    expect('area' in noAreas.beds[0]!).toBe(false);
  });

  it('looks up the centroid, not a vertex', () => {
    // Bed vertices straddle the area edge at x 10; the centroid (12, 4) is outside the area.
    const d = design({ beds: [bed('b1', 'Bed', rect(8, 2, 16, 6))], areas: [area('a1', 'Left', 0, 0, 10, 10)] });
    expect('area' in run(d).beds[0]!).toBe(false);
  });
});

describe('existing fields stay equal to the task 1 golden', () => {
  const GOLDEN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'golden');
  const read = (name: string) => JSON.parse(readFileSync(path.join(GOLDEN_DIR, name), 'utf8'));
  const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g;

  it('legacy fixture: six fields match the golden, siteWarnings and keptItems are empty', () => {
    const fixture = DesignSchema.parse(read('legacy-design.fixture.json')) as Design;
    const fullCatalogue = loadCatalogue();
    const r = checkDesign(fixture, fullCatalogue, YEAR);
    expect(r.siteWarnings).toEqual([]);
    expect(r.keptItems).toEqual([]);

    // plan-3d-view adds matureSpread / matureHeight to each plants entry. Strip only those,
    // compare the rest to the golden, and check the two values against the catalogue.
    const strippedPlants: Record<string, unknown> = {};
    for (const [plantId, entry] of Object.entries(r.plants)) {
      const { matureSpread, matureHeight, ...rest } = entry;
      strippedPlants[plantId] = rest;
      expect(matureSpread, `matureSpread of ${plantId}`).toEqual(fullCatalogue.getPlant(plantId)?.matureSpread);
      expect(matureHeight, `matureHeight of ${plantId}`).toEqual(fullCatalogue.getPlant(plantId)?.matureHeight);
    }

    const six = {
      beds: r.beds,
      warnings: [...r.warnings].sort((a, b) =>
        `${a.plantId}|${a.kind}|${a.message}` < `${b.plantId}|${b.kind}|${b.message}` ? -1 : 1,
      ),
      unknownPlantIds: r.unknownPlantIds,
      plants: strippedPlants,
      location: r.location,
      winterShadows: r.winterShadows,
    };
    const seen = new Map<string, string>();
    const normalised = JSON.parse(
      JSON.stringify(six).replace(UUID, (m) => {
        if (!seen.has(m)) seen.set(m, `id-${seen.size + 1}`);
        return seen.get(m)!;
      }),
    );
    expect(normalised).toEqual(read('legacy.check.golden.json'));
  });
});
