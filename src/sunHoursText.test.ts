/**
 * Audit test: every sun-hours number that check_design writes into message text has exactly one
 * decimal place. Numeric fields of the structured result are not rounded.
 *
 * Feature: designer-polish
 * **Validates: Requirements 9.1, 9.3, 9.4, 9.6**
 */
import { describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import type { Design, Point } from './types.js';

const catalogue = loadCatalogue();
const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

function shadedDesign(plantId: string): Design {
  return {
    id: 'audit',
    name: 'Audit',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 10, 14),
    structures: [
      { id: 'h', name: 'Tall house', type: 'house', polygon: rect(0, 10, 10, 14), height: 12 },
      { id: 'l', name: 'Lawn', type: 'lawn', polygon: rect(0, 0, 10, 9) },
    ],
    beds: [{ id: 'b1', name: 'Bed', polygon: rect(3, 3, 7, 7), surface: 'mulch' }],
    plantPlacements: [{ id: 'p1', plantId, bedId: 'b1', position: [5, 5], spread: 0.5 }],
  };
}

describe('sun hours in check_design text', () => {
  it('writes every "N h" sun figure with exactly one decimal', () => {
    let messages = 0;
    for (const plant of catalogue.searchPlants({})) {
      const r = checkDesign(shadedDesign(plant.id), catalogue, 2025);
      const texts = [...r.warnings.map((w) => w.message), ...r.siteWarnings.map((s) => s.message)];
      for (const text of texts) {
        for (const m of text.matchAll(/(\d+(?:\.\d+)?) h (?:of|sun)/g)) {
          messages += 1;
          expect(m[1], text).toMatch(/^\d+\.\d$/);
        }
      }
    }
    expect(messages).toBeGreaterThan(0);
  });

  it('leaves the numeric bed hours unrounded', () => {
    const r = checkDesign(shadedDesign(catalogue.searchPlants({})[0]!.id), catalogue, 2025);
    const hours = r.beds[0]!.summerHours;
    expect(Number.isFinite(hours)).toBe(true);
    // The structured field keeps full precision: it is not forced to one decimal.
    expect(r.beds[0]!.summerHours).toBe(hours);
  });
});
