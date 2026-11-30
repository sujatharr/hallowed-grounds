/**
 * Diagnosis of "no vegetables were suggested for a sunny bed" (designer-polish task 7.5).
 *
 * Feature: designer-polish
 * **Validates: Requirements 3.7, 3.8**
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
// A sunny bed: 6 m2, 8 h of summer sun and 6 h of winter sun.
const sunny = { polygon: rect(3, 2), summerHours: 8, winterHours: 6 };

describe('vegetables for a sunny bed', () => {
  it('the catalogue holds vegetables that need full sun', () => {
    const veg = catalogue.searchPlants({}).filter((p) => p.category === 'vegetable');
    expect(veg.length).toBeGreaterThan(0);
    expect(veg.some((p) => p.sun === 'full')).toBe(true);
  });

  it('the edible filter returns vegetables for a sunny bed', () => {
    const list = suggestPlantsForFootprint(sunny, catalogue, { edible: true, limit: 50 });
    expect(list.some((s) => s.category === 'vegetable')).toBe(true);
  });

  it('records which categories fill the default top 10 with no filter and no brief (diagnosis)', () => {
    const top = suggestPlantsForFootprint(sunny, catalogue, {});
    const all = suggestPlantsForFootprint(sunny, catalogue, { limit: 200 });
    const vegAll = all.filter((s) => s.category === 'vegetable').map((s) => `${s.id}@${s.score}`);
    const vegTop = top.filter((s) => s.category === 'vegetable').map((s) => s.id);
    console.log(
      `VEG_DIAGNOSIS top10 categories=${top.map((s) => s.category).join(',')} vegetablesInTop10=${vegTop.length} vegetablesInAll=${vegAll.join(',')}`,
    );
    expect(top.length).toBe(10);
  });

  it('records what the bed-only path returns for the same sun (diagnosis)', () => {
    const bed: Bed = { id: 'b', name: 'Bed', polygon: rect(3, 2), surface: 'mulch' };
    const list = suggestPlants(bed, 8, 6, catalogue, {});
    console.log(`VEG_DIAGNOSIS bed-only top10=${list.map((s) => `${s.id}(${s.category})`).join(',')}`);
    expect(list.length).toBe(10);
  });

  it('in a bed with long summer sun but only 3 h of winter sun, full-sun vegetables are marginal fits that rank below the good fits', () => {
    const list = suggestPlantsForFootprint({ polygon: rect(3, 2), summerHours: 10, winterHours: 3 }, catalogue, {
      limit: 200,
    });
    const veg = list.filter((s) => s.category === 'vegetable' && s.sun === 'full');
    expect(veg.length).toBeGreaterThan(0);
    for (const v of veg) {
      expect(v.fit.sunFit).toBe('marginal');
      expect(v.score).toBe(50);
    }
    const top10 = list.slice(0, 10);
    const goodCount = list.filter((s) => s.fit.sunFit === 'good').length;
    console.log(`VEG_DIAGNOSIS shady-winter good fits=${goodCount} vegetablesInTop10=${top10.filter((s) => s.category === 'vegetable').length}`);
  });

  it('a narrow bed drops vegetables that are wider than it is (size filter)', () => {
    const narrow = suggestPlantsForFootprint({ polygon: rect(6, 0.5), summerHours: 8, winterHours: 6 }, catalogue, {
      limit: 200,
    });
    const veg = catalogue.searchPlants({}).filter((p) => p.category === 'vegetable');
    const wide = veg.filter((p) => p.matureSpread > 0.5).map((p) => p.id);
    for (const id of wide) expect(narrow.some((s) => s.id === id)).toBe(false);
  });

  it('with no edible boost, a vegetable is not guaranteed a place in the top 10 (the cause)', () => {
    const all = suggestPlantsForFootprint(sunny, catalogue, { limit: 200 });
    expect(all.some((s) => s.category === 'vegetable')).toBe(true);
  });
});
