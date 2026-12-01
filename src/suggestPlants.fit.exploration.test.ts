/**
 * designer-fit task 1 (bug condition exploration): suggest_plants and apply_layout must agree.
 * MUST FAIL on unfixed code: suggestions carry no `fits` marker and are not ranked by it.
 *
 * Feature: designer-fit, Property 1
 * **Validates: Requirements 2.1, 2.2**
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyLayout } from './applyLayout.js';
import type { LayoutInput } from './applyLayout.js';
import { createDraft } from './drafts.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { sunVerdicts } from './plants/sunVerdict.js';
import { bedSunHours } from './sun/sunHours.js';
import { defaultAnalysisDates } from './sun/sunPosition.js';
import { suggestPlantsForFootprint } from './suggestPlants.js';
import type { Design, Point } from './types.js';

const YEAR = 2025;
const NUM_RUNS = 20;
const catalogue = loadCatalogue();
const byId = new Map(catalogue.searchPlants({}).map((p) => [p.id, p]));

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

type Fitted = { id: string; fits?: boolean };

describe('suggest_plants fits marker', () => {
  it('marks every plant for a 4.6 h winter and 14.0 h summer bed with the shared rule', () => {
    const list = suggestPlantsForFootprint(
      { polygon: box(0, 0, 6, 6), summerHours: 14.0, winterHours: 4.6 },
      catalogue,
      { limit: 100 },
    ) as Fitted[];
    expect(list.length).toBeGreaterThan(0);
    for (const s of list) {
      const expected = sunVerdicts(byId.get(s.id)!.sun, 14.0, 4.6).length === 0;
      expect(s.fits, `${s.id} has no fits marker`).toBe(expected);
    }
  });

  it('fits is true exactly when sunVerdicts is empty, and fitting plants rank first (random hours)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 160 }), fc.integer({ min: 0, max: 160 }), (s10, w10) => {
        const summer = s10 / 10;
        const winter = w10 / 10;
        const list = suggestPlantsForFootprint(
          { polygon: box(0, 0, 6, 6), summerHours: summer, winterHours: winter },
          catalogue,
          { limit: 100 },
        ) as Fitted[];
        let sawNonFit = false;
        for (const s of list) {
          const expected = sunVerdicts(byId.get(s.id)!.sun, summer, winter).length === 0;
          expect(s.fits, `${s.id} at ${summer}/${winter}`).toBe(expected);
          if (s.fits === false) sawNonFit = true;
          if (s.fits === true) expect(sawNonFit, `${s.id} ranked after a non-fitting plant`).toBe(false);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

let n = 0;
const idFactory = (): string => {
  n += 1;
  return `88888888-8888-4888-8888-${n.toString(16).padStart(12, '0')}`;
};

describe('suggest_plants agrees with apply_layout', () => {
  it('fits is true exactly when applyLayout accepts the plant in that bed (random lots)', () => {
    const SMALL = catalogue
      .searchPlants({})
      .filter((p) => p.matureSpread <= 1.2)
      .map((p) => p.id);
    fc.assert(
      fc.property(
        fc.record({
          northAngle: fc.integer({ min: 0, max: 359 }),
          houseX: fc.integer({ min: 0, max: 6 }),
          houseY: fc.integer({ min: 7, max: 10 }),
          houseHeight: fc.integer({ min: 3, max: 20 }),
        }),
        (s) => {
          const source: Design = {
            id: '99999999-9999-4999-8999-000000000001',
            name: 'Prop lot',
            postcode: '4000',
            northAngle: s.northAngle,
            lotBoundary: box(0, 0, 14, 14),
            structures: [
              { id: 'h', name: 'House', type: 'house', polygon: box(s.houseX, s.houseY, s.houseX + 8, 14), height: s.houseHeight },
            ],
            beds: [],
            plantPlacements: [],
          };
          const bedPoly = box(2, 1.5, 7, 6);
          const [summerDate, , winterDate] = defaultAnalysisDates(YEAR);
          const summer = bedSunHours(bedPoly, undefined, source, summerDate!);
          const winter = bedSunHours(bedPoly, undefined, source, winterDate!);
          const list = suggestPlantsForFootprint(
            { polygon: bedPoly, summerHours: summer, winterHours: winter },
            catalogue,
            { limit: 100 },
          ) as Fitted[];
          for (const sug of list.filter((x) => SMALL.includes(x.id)).slice(0, 5)) {
            const draft = createDraft(source, 'Draft', idFactory()).design;
            const layout: LayoutInput = {
              beds: [{ name: 'Bed', polygon: bedPoly, plants: [{ plantId: sug.id, count: 1 }] }],
            };
            const result = applyLayout(draft, layout, catalogue, idFactory, YEAR);
            expect(sug.fits, `${sug.id}: suggest says ${String(sug.fits)}, apply_layout ok=${result.ok}`).toBe(result.ok);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  }, 60_000);
});
