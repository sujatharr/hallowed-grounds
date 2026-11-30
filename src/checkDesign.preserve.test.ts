/**
 * Preservation test for the sun-hours formatter and sun-verdict refactors (designer-polish task 3).
 * It pins the scorch and sulk conditions and their message text with a reference copy of the
 * rules, so it passes before and after checkDesign.ts is refactored.
 *
 * Feature: designer-polish
 * **Validates: Requirements 9.4, 9.5, 15.3, 18.1, 18.2**
 */
import { describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import { myYard } from './fixtures/myYard.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { SUN_BANDS } from './plants/sunBand.js';
import type { Design, Point } from './types.js';

const YEAR = 2025;
const catalogue = loadCatalogue();

const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

function lot(shaded: boolean, plantId: string): Design {
  return {
    id: 'preserve',
    name: 'Preserve',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 10, 10),
    structures: shaded ? [{ id: 's1', name: 'Tall house', type: 'house', polygon: rect(0, 7.5, 10, 10), height: 12 }] : [],
    beds: [{ id: 'b1', name: 'Bed', polygon: rect(3, 3, 7, 7), surface: 'mulch' }],
    plantPlacements: [{ id: 'p1', plantId, bedId: 'b1', position: [5, 5], spread: 0.5 }],
  };
}

/** Reference copy of the rules as they were before the refactor. */
function referenceKinds(design: Design): { kind: 'scorch' | 'sulk'; message: string }[] {
  const result = checkDesign(design, catalogue, YEAR);
  const bed = result.beds[0]!;
  const plant = catalogue.getPlant(design.plantPlacements[0]!.plantId)!;
  const band = SUN_BANDS[plant.sun];
  const out: { kind: 'scorch' | 'sulk'; message: string }[] = [];
  if (bed.summerHours > band.max + 1) {
    out.push({
      kind: 'scorch',
      message: `${plant.commonName} will scorch: ${bed.summerHours.toFixed(1)} h of summer sun in ${bed.name} exceeds its ${band.max} h limit.`,
    });
  }
  const low = Math.min(bed.summerHours, bed.winterHours);
  if (low < band.min - 1) {
    out.push({
      kind: 'sulk',
      message: `${plant.commonName} will sulk: only ${low.toFixed(1)} h of sun in ${bed.name}, it needs ${band.min} h.`,
    });
  }
  return out;
}

describe('checkDesign scorch and sulk are preserved', () => {
  const plants = catalogue.searchPlants({});

  it('the catalogue has plants to test', () => {
    expect(plants.length).toBeGreaterThan(0);
  });

  for (const shaded of [false, true]) {
    it(`matches the reference rules for every plant in an ${shaded ? 'shaded' : 'open'} bed`, () => {
      let sawScorch = false;
      let sawSulk = false;
      for (const plant of plants) {
        const design = lot(shaded, plant.id);
        const actual = checkDesign(design, catalogue, YEAR)
          .warnings.filter((w) => w.kind === 'scorch' || w.kind === 'sulk')
          .map((w) => ({ kind: w.kind, message: w.message }));
        const expected = referenceKinds(design);
        expect(actual).toEqual(expected);
        if (expected.some((e) => e.kind === 'scorch')) sawScorch = true;
        if (expected.some((e) => e.kind === 'sulk')) sawSulk = true;
      }
      // Across the whole catalogue both lots must produce at least one of the two kinds.
      expect(sawScorch || sawSulk).toBe(true);
    });
  }

  it('produces both kinds somewhere across the open and shaded lots', () => {
    const kinds = new Set<string>();
    for (const shaded of [false, true]) {
      for (const plant of plants) {
        for (const w of checkDesign(lot(shaded, plant.id), catalogue, YEAR).warnings) kinds.add(w.kind);
      }
    }
    expect(kinds.has('scorch')).toBe(true);
    expect(kinds.has('sulk')).toBe(true);
  });

  it('My yard still checks with one-decimal site messages', () => {
    const result = checkDesign(myYard, catalogue, YEAR);
    for (const s of result.siteWarnings) {
      for (const m of s.message.matchAll(/(\d+(?:\.\d+)?) h of winter sun/g)) {
        expect(m[1]).toMatch(/^\d+\.\d$/);
      }
    }
  });
});
