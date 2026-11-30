import { describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import { checkDesignOutput } from './outputSchemas.js';
import { CATEGORIES } from './plants/types.js';
import type { Category, Plant, PlantCatalogue } from './plants/types.js';
import type { Design } from './types.js';

function plant(id: string, category: Category): Plant {
  return {
    id,
    commonName: `Common ${id}`,
    botanicalName: `Botanica ${id}`,
    category,
    form: 'herb',
    sun: 'full',
    matureSpread: 1,
    matureHeight: 1,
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

// One plant per category, so every Category value is exercised.
const plants = CATEGORIES.map((c) => plant(`plant-${c}`, c));
const catalogue: PlantCatalogue = {
  getPlant: (id) => plants.find((p) => p.id === id),
  searchPlants: () => plants,
};

const design: Design = {
  id: 'd1',
  name: 'D',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: [
    [0, 0],
    [20, 0],
    [20, 20],
    [0, 20],
  ],
  structures: [],
  beds: [
    {
      id: 'b1',
      name: 'Front',
      polygon: [
        [8, 8],
        [12, 8],
        [12, 12],
        [8, 12],
      ],
      surface: 'mulch',
    },
  ],
  plantPlacements: plants.map((p, i) => ({
    id: `pl${i}`,
    plantId: p.id,
    bedId: 'b1',
    position: [9 + (i % 3), 9 + Math.floor(i / 3)],
    spread: 0.5,
  })),
};

describe('check_design plants category', () => {
  const result = checkDesign(design, catalogue, 2025);

  it('gives every plants entry its catalogue Category', () => {
    expect(Object.keys(result.plants)).toHaveLength(plants.length);
    for (const p of plants) {
      expect(CATEGORIES).toContain(result.plants[p.id]?.category);
      expect(result.plants[p.id]?.category).toBe(p.category);
    }
  });

  it('validates against the check_design output schema', () => {
    for (const [key, schema] of Object.entries(checkDesignOutput)) {
      expect(schema.safeParse((result as unknown as Record<string, unknown>)[key]).success, key).toBe(true);
    }
  });

  it('rejects a plants entry with a missing or invalid category', () => {
    const entry = { commonName: 'a', botanicalName: 'b' };
    expect(checkDesignOutput.plants.safeParse({ x: entry }).success).toBe(false);
    expect(checkDesignOutput.plants.safeParse({ x: { ...entry, category: 'tree' } }).success).toBe(false);
  });

  it('leaves the other check_design fields in place', () => {
    expect(Object.keys(result).sort()).toEqual(
      // siteWarnings and keptItems were added by landscape-elements (Requirements 12.1, 9.9).
      // structureHeights, sceneSun and windowViews were added by plan-3d-view.
      [
        'beds',
        'keptItems',
        'location',
        'plants',
        'sceneSun',
        'siteWarnings',
        'structureHeights',
        'unknownPlantIds',
        'warnings',
        'windowViews',
        'winterShadows',
      ].sort(),
    );
  });
});
