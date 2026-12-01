/**
 * Feature: designer-polish
 * **Validates: Requirements 16.7, 16.8**
 */
import { describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { suggestPlants, suggestPlantsForFootprint } from './suggestPlants.js';
import type { Bed, Point } from './types.js';

const catalogue = loadCatalogue();
const rect = (w: number, d: number): Point[] => [
  [0, 0],
  [w, 0],
  [w, d],
  [0, d],
];

describe('brisbaneNotes on suggestions', () => {
  it('the catalogue has a brisbaneNotes field on its plants', () => {
    const plants = catalogue.searchPlants({});
    expect(plants.length).toBeGreaterThan(0);
    for (const p of plants) expect(typeof p.brisbaneNotes).toBe('string');
    expect(plants.some((p) => p.brisbaneNotes.length > 0)).toBe(true);
  });

  it('adds the catalogue notes to every footprint suggestion', () => {
    const list = suggestPlantsForFootprint({ polygon: rect(5, 3), summerHours: 8, winterHours: 6 }, catalogue, {
      limit: 50,
    });
    expect(list.length).toBeGreaterThan(0);
    for (const s of list) expect(s.brisbaneNotes).toBe(catalogue.getPlant(s.id)!.brisbaneNotes);
  });

  it('does not add notes to a bed-only call', () => {
    const bed: Bed = { id: 'b', name: 'Bed', polygon: rect(5, 3), surface: 'mulch' };
    for (const s of suggestPlants(bed, 8, 6, catalogue, {})) expect('brisbaneNotes' in s).toBe(false);
  });

  it('changes neither scores nor order (fitting plants first, then score, then id)', () => {
    const polygon = rect(5, 3);
    const a = suggestPlantsForFootprint({ polygon, summerHours: 8, winterHours: 6 }, catalogue, { limit: 50 });
    expect(a.map((s) => s.id)).toEqual(
      [...a]
        .sort((x, y) => Number(y.fits) - Number(x.fits) || y.score - x.score || (x.id < y.id ? -1 : 1))
        .map((s) => s.id),
    );
  });
});
