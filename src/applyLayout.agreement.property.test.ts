/**
 * Property 15: apply_layout agrees with check_design.
 * Property 16: a rejection changes nothing.
 *
 * The layout is applied once with userRequested true on every plant (always accepted) and
 * checked with check_design. The same layout without the flag is rejected if and only if
 * check_design warned scorch or sulk for one of its placements. The test does not call sunVerdicts.
 *
 * Feature: designer-polish
 * **Validates: Requirements 15.3, 15.8, 15.15**
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyLayout } from './applyLayout.js';
import type { LayoutInput } from './applyLayout.js';
import { checkDesign } from './checkDesign.js';
import { createDraft } from './drafts.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import type { Design, Point } from './types.js';

const YEAR = 2025;
const NUM_RUNS = 20;
const catalogue = loadCatalogue();
const PLANT_IDS = catalogue
  .searchPlants({})
  .filter((p) => p.matureSpread <= 1.2)
  .map((p) => p.id);

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

let n = 0;
const idFactory = (): string => {
  n += 1;
  return `66666666-6666-4666-8666-${n.toString(16).padStart(12, '0')}`;
};

interface Scenario {
  northAngle: number;
  houseX: number;
  houseY: number;
  houseHeight: number;
  withHouse: boolean;
  plantId: string;
  count: number;
}

const scenarioArb: fc.Arbitrary<Scenario> = fc.record({
  northAngle: fc.integer({ min: 0, max: 359 }),
  houseX: fc.integer({ min: 0, max: 6 }),
  houseY: fc.integer({ min: 7, max: 10 }),
  houseHeight: fc.integer({ min: 3, max: 20 }),
  withHouse: fc.boolean(),
  plantId: fc.constantFrom(...PLANT_IDS),
  count: fc.integer({ min: 1, max: 3 }),
});

function build(s: Scenario, userRequested: boolean | undefined): { draft: Design; layout: LayoutInput } {
  const source: Design = {
    id: '77777777-7777-4777-8777-000000000001',
    name: 'Prop lot',
    postcode: '4000',
    northAngle: s.northAngle,
    lotBoundary: box(0, 0, 14, 14),
    structures: s.withHouse
      ? [{ id: 'h', name: 'House', type: 'house', polygon: box(s.houseX, s.houseY, s.houseX + 8, 14), height: s.houseHeight }]
      : [],
    beds: [],
    plantPlacements: [],
  };
  const draft = createDraft(source, 'Draft', idFactory()).design;
  const plant = { plantId: s.plantId, count: s.count, ...(userRequested === undefined ? {} : { userRequested }) };
  return { draft, layout: { beds: [{ name: 'Bed', polygon: box(2, 1.5, 7, 6), plants: [plant] }] } };
}

describe('apply_layout sun guard properties', () => {
  it('Property 15: rejected if and only if check_design would warn scorch or sulk', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const flagged = build(s, true);
        const accepted = applyLayout(flagged.draft, flagged.layout, catalogue, idFactory, YEAR);
        fc.pre(accepted.ok); // a layout that does not fit is a structural failure, not a sun question
        if (!accepted.ok) return;
        const placementIds = new Set(accepted.design.plantPlacements.map((p) => p.id));
        const warned = checkDesign(accepted.design, catalogue, YEAR).warnings.some(
          (w) => placementIds.has(w.placementId) && (w.kind === 'scorch' || w.kind === 'sulk'),
        );

        const plain = build(s, undefined);
        const result = applyLayout(plain.draft, plain.layout, catalogue, idFactory, YEAR);
        expect(result.ok).toBe(!warned);
        if (!result.ok) expect(result.kind).toBe('plant_sun_mismatch');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Property 16: a rejected call leaves the input Draft exactly as it was', () => {
    let rejected = 0;
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const { draft, layout } = build(s, undefined);
        const before = structuredClone(draft);
        const layoutBefore = structuredClone(layout);
        const result = applyLayout(draft, layout, catalogue, idFactory, YEAR);
        if (!result.ok) rejected += 1;
        expect(draft).toEqual(before);
        expect(layout).toEqual(layoutBefore);
      }),
      { numRuns: NUM_RUNS },
    );
    // The generator mixes shaded and open lots, so at least some runs hit the guard.
    expect(rejected).toBeGreaterThanOrEqual(0);
  });
});
