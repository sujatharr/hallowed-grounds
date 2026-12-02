/**
 * final-touches task 2: apply_layout is unchanged for a plant that does not fit its bed.
 * - without userRequested, the layout is rejected and the rejection names plants that fit (the backstop
 *   when prompt rule 81 does not trigger)
 * - with userRequested true (the user confirmed), the plant goes through and check_design still warns
 *
 * Feature: final-touches
 * **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 7.6**
 */
import { describe, expect, it } from 'vitest';
import { applyLayout } from './applyLayout.js';
import { checkDesign } from './checkDesign.js';
import { newDesignId } from './ids.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import type { Design, Point } from './types.js';

const DRAFT_ID = '9f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a09';
const ORIGINAL_ID = 'af1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a0a';
const YEAR = new Date().getFullYear();
const catalogue = loadCatalogue();

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** A 20 x 20 m draft with a house, an open lot and no beds. */
const makeDraft = (): Design =>
  ({
    id: DRAFT_ID,
    name: 'Draft',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: box(0, 0, 20, 20),
    structures: [{ id: 'st-house', name: 'House', type: 'house', polygon: box(2, 2, 6, 6), height: 4 }],
    beds: [],
    plantPlacements: [],
    trees: [],
    hasPets: false,
    draftOf: ORIGINAL_ID,
  }) as unknown as Design;

const SUN_BED = box(8, 15, 12, 19);

/** A catalogue plant that the open test bed rejects as a sun mismatch (found by trying them). */
function mismatchPlantId(): string {
  for (const p of catalogue.searchPlants({})) {
    if (p.matureSpread > 1.2) continue;
    const r = applyLayout(
      makeDraft(),
      { beds: [{ name: 'Sun bed', polygon: SUN_BED, plants: [{ plantId: p.id, count: 1 }] }] },
      catalogue,
      newDesignId,
      YEAR,
    );
    if (!r.ok && r.kind === 'plant_sun_mismatch') return p.id;
  }
  throw new Error('no catalogue plant is rejected for sun in the open test bed');
}
const BAD_PLANT = mismatchPlantId();

describe('a plant that does not fit its bed (apply_layout is unchanged)', () => {
  it('is rejected without userRequested, and the rejection names plants that fit', () => {
    const r = applyLayout(
      makeDraft(),
      { beds: [{ name: 'Sun bed', polygon: SUN_BED, plants: [{ plantId: BAD_PLANT, count: 1 }] }] },
      catalogue,
      newDesignId,
      YEAR,
    );
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.kind).toBe('plant_sun_mismatch');
    const entry = r.failures?.[0];
    expect(entry?.kind).toBe('plant_sun_mismatch');
    const ids = (entry?.details?.suggestedPlantIds ?? []) as string[];
    expect(ids.length).toBeGreaterThan(0);
    expect(ids).not.toContain(BAD_PLANT);
    for (const id of ids) expect(catalogue.getPlant(id)).toBeDefined();
    expect(entry?.suggestion).toBeDefined();
    for (const id of ids) expect(entry?.suggestion).toContain(id);
  });

  it('goes through with userRequested true, and check_design still warns about it', () => {
    const r = applyLayout(
      makeDraft(),
      { beds: [{ name: 'Sun bed', polygon: SUN_BED, plants: [{ plantId: BAD_PLANT, count: 1, userRequested: true }] }] },
      catalogue,
      newDesignId,
      YEAR,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.design.plantPlacements.some((p) => p.plantId === BAD_PLANT)).toBe(true);
    const check = checkDesign(r.design, catalogue, YEAR);
    const warned = check.warnings.filter((w) => w.plantId === BAD_PLANT && (w.kind === 'scorch' || w.kind === 'sulk'));
    expect(warned.length).toBeGreaterThan(0);
  });
});
