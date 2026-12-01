/**
 * designer-fit task 2 (preservation): suggest_plants keeps every existing field, and apply_layout
 * still places a plant the user named even when it does not fit.
 *
 * The tests run on a catalogue limited to the 51 plants that existed before this spec, so they pass
 * on the unfixed catalogue and on the merged one. Bed-only order is pinned exactly (fits-first ranking
 * does not apply to it). Footprint results are compared per id and as sets, so they survive
 * fits-first ordering.
 *
 * Feature: designer-fit, Property 2: Preservation
 * **Validates: Requirements 3.1, 3.2, 3.3**
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyLayout } from './applyLayout.js';
import type { LayoutInput } from './applyLayout.js';
import { checkDesign } from './checkDesign.js';
import { createDraft } from './drafts.js';
import { inscribedCircleDiameter } from './plants/overlap.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { sunFit } from './plants/sunBand.js';
import type { PlantCatalogue } from './plants/types.js';
import { suggestPlants, suggestPlantsForFootprint } from './suggestPlants.js';
import type { Bed, Design, Point } from './types.js';

const NUM_RUNS = 20;

const ORIGINAL_IDS = [
  'basil', 'rosemary', 'lemongrass', 'vietnamese_mint', 'chives', 'oregano', 'cherry_tomato', 'chilli',
  'eggplant', 'sweet_potato', 'silverbeet', 'meyer_lemon', 'passionfruit', 'pawpaw', 'pineapple',
  'dwarf_banana', 'frangipani', 'hibiscus', 'society_garlic', 'lavender', 'lilly_pilly', 'grevillea',
  'bottlebrush', 'kangaroo_paw', 'finger_lime', 'gardenia', 'azalea', 'camellia', 'plumbago', 'dichondra',
  'native_violet', 'pigface', 'scaevola', 'birds_nest_fern', 'boston_fern', 'cast_iron_plant', 'clivia',
  'thyme', 'sage', 'mint', 'murraya', 'star_jasmine', 'lemon_myrtle', 'tahitian_lime', 'cuban_oregano',
  'port_wine_magnolia', 'brunfelsia', 'blushing_bromeliad', 'liriope', 'lomandra', 'lilly_pilly_resistant',
];

const full = loadCatalogue();
const original = new Set(ORIGINAL_IDS);
const catalogue: PlantCatalogue = {
  getPlant: (id) => (original.has(id) ? full.getPlant(id) : undefined),
  searchPlants: (q) => full.searchPlants(q).filter((p) => original.has(p.id)),
};

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

// Fixed design: a 1.3 m square, 6 h summer sun and 4 h winter sun.
// Sun bands with 1 h tolerance: full 5 to 25, part 2 to 7, shade -1 to 4.
// Part-sun plants are inside both, so they are 'good'. Full and shade plants are inside one, so 'marginal'.
const SQUARE = box(0, 0, 1.3, 1.3);
const GOOD_IDS = [
  'azalea', 'blushing_bromeliad', 'cuban_oregano', 'dichondra', 'liriope', 'mint', 'silverbeet', 'vietnamese_mint',
];
const MARGINAL_IDS = [
  'basil', 'birds_nest_fern', 'boston_fern', 'cast_iron_plant', 'cherry_tomato', 'chilli', 'chives', 'clivia',
  'eggplant', 'kangaroo_paw', 'lavender', 'lemongrass', 'lomandra', 'native_violet', 'oregano', 'pineapple',
  'rosemary', 'sage', 'scaevola', 'society_garlic', 'thyme',
];

describe('bed-only suggest_plants keeps its order and fields', () => {
  const bed: Bed = { id: 'b', name: 'Bed', polygon: SQUARE, surface: 'mulch' };

  it('returns the literal top 10 in the literal order for the fixed bed', () => {
    const list = suggestPlants(bed, 6, 4, catalogue, {});
    expect(list.map((s) => [s.id, s.score, s.fit.sunFit])).toEqual([
      ['azalea', 100, 'good'],
      ['blushing_bromeliad', 100, 'good'],
      ['cuban_oregano', 100, 'good'],
      ['dichondra', 100, 'good'],
      ['liriope', 100, 'good'],
      ['mint', 100, 'good'],
      ['silverbeet', 100, 'good'],
      ['vietnamese_mint', 100, 'good'],
      ['basil', 50, 'marginal'],
      ['birds_nest_fern', 50, 'marginal'],
    ]);
  });

  it('gives each entry exactly the existing fields, equal to the catalogue values', () => {
    const list = suggestPlants(bed, 6, 4, catalogue, {});
    for (const entry of list) {
      // The bed-only shape gains `fits` in task 3.3; every other field must stay as it is.
      const { fits: _fits, ...s } = entry as typeof entry & { fits?: boolean };
      const p = catalogue.getPlant(s.id)!;
      expect(s).toEqual({
        id: p.id,
        commonName: p.commonName,
        botanicalName: p.botanicalName,
        category: p.category,
        sun: p.sun,
        matureSpread: p.matureSpread,
        toxicToPets: p.toxicToPets,
        possumFavourite: p.possumFavourite,
        verified: p.verified,
        score: s.fit.sunFit === 'good' ? 100 : 50,
        fit: { sunFit: s.fit.sunFit, sizeFit: 'fits' },
      });
    }
  });

  it('property: the order is score desc then id asc and equals an independent reference (random hours)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 160 }), fc.integer({ min: 0, max: 160 }), (s10, w10) => {
        const summer = s10 / 10;
        const winter = w10 / 10;
        const bigBed: Bed = { id: 'b', name: 'Bed', polygon: box(0, 0, 6, 6), surface: 'mulch' };
        const diameter = inscribedCircleDiameter(bigBed.polygon);
        const ref = catalogue
          .searchPlants({})
          .filter((p) => p.matureSpread <= diameter && sunFit(p.sun, summer, winter) !== 'none')
          .map((p) => ({ id: p.id, score: sunFit(p.sun, summer, winter) === 'good' ? 100 : 50 }))
          .sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
          .slice(0, 10);
        const actual = suggestPlants(bigBed, summer, winter, catalogue, {}).map((s) => ({ id: s.id, score: s.score }));
        expect(actual).toEqual(ref);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('footprint suggest_plants keeps every existing field', () => {
  const fixed = suggestPlantsForFootprint({ polygon: SQUARE, summerHours: 6, winterHours: 4 }, catalogue, { limit: 100 });

  it('returns exactly the literal set of 29 ids for the fixed footprint', () => {
    expect(fixed.map((s) => s.id).sort()).toEqual([...GOOD_IDS, ...MARGINAL_IDS].sort());
  });

  it('gives each id the literal score and fit, the reason sun_fit, and the catalogue name and notes', () => {
    const byId = new Map(fixed.map((s) => [s.id, s]));
    for (const id of GOOD_IDS) {
      expect(byId.get(id)).toMatchObject({ score: 100, fit: { sunFit: 'good', sizeFit: 'fits' }, reasons: ['sun_fit'] });
    }
    for (const id of MARGINAL_IDS) {
      expect(byId.get(id)).toMatchObject({ score: 50, fit: { sunFit: 'marginal', sizeFit: 'fits' }, reasons: ['sun_fit'] });
    }
    for (const s of fixed) {
      const p = catalogue.getPlant(s.id)!;
      expect(s.commonName).toBe(p.commonName);
      expect(s.brisbaneNotes).toBe(p.brisbaneNotes);
      expect(typeof s.recommendedCount).toBe('number');
      expect(s.recommendedCount).toBeGreaterThanOrEqual(1);
    }
  });

  it('gives the literal recommendedCount for a sample of plants', () => {
    const byId = new Map(fixed.map((s) => [s.id, s.recommendedCount]));
    expect({
      azalea: byId.get('azalea'),
      basil: byId.get('basil'),
      rosemary: byId.get('rosemary'),
      clivia: byId.get('clivia'),
    }).toEqual({ azalea: 1, basil: 9, rosemary: 1, clivia: 2 });
  });

  it('property: for random sun hours every existing field is kept and the id set is the same (no limit applies)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 160 }), fc.integer({ min: 0, max: 160 }), (s10, w10) => {
        const summer = s10 / 10;
        const winter = w10 / 10;
        const polygon = box(0, 0, 6, 6);
        const diameter = inscribedCircleDiameter(polygon);
        const expected = catalogue
          .searchPlants({})
          .filter((p) => p.matureSpread <= diameter && sunFit(p.sun, summer, winter) !== 'none');
        const list = suggestPlantsForFootprint({ polygon, summerHours: summer, winterHours: winter }, catalogue, {
          limit: 100,
        });
        expect(list.map((s) => s.id).sort()).toEqual(expected.map((p) => p.id).sort());
        for (const s of list) {
          const p = catalogue.getPlant(s.id)!;
          const fit = sunFit(p.sun, summer, winter);
          expect(s.commonName).toBe(p.commonName);
          expect(s.botanicalName).toBe(p.botanicalName);
          expect(s.score).toBe(fit === 'good' ? 100 : 50);
          expect(s.fit).toEqual({ sunFit: fit, sizeFit: 'fits' });
          expect(s.reasons).toEqual(['sun_fit']);
          expect(s.brisbaneNotes).toBe(p.brisbaneNotes);
          expect(s.recommendedCount).toBeGreaterThanOrEqual(1);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('apply_layout still places a plant the user named even when it does not fit', () => {
  const YEAR = 2025;
  let counter = 0;
  const idFactory = (): string => {
    counter += 1;
    return `77777777-7777-4777-8777-${counter.toString(16).padStart(12, '0')}`;
  };
  const lot: Design = {
    id: '66666666-6666-4666-8666-000000000001',
    name: 'Open lot',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: box(0, 0, 14, 14),
    structures: [],
    beds: [],
    plantPlacements: [],
  };

  // A small plant that check_design says would scorch in the open bed.
  const bedPoly = box(3, 2, 8, 7);
  const scorchy = (() => {
    for (const p of catalogue.searchPlants({})) {
      if (p.matureSpread > 1.2) continue;
      const d: Design = {
        ...lot,
        beds: [{ id: 'b', name: 'Bed', polygon: bedPoly, surface: 'mulch' }],
        plantPlacements: [{ id: 'p', plantId: p.id, bedId: 'b', position: [5, 4], spread: 0.5 }],
      };
      if (checkDesign(d, catalogue, YEAR).warnings.some((w) => w.kind === 'scorch')) return p;
    }
    throw new Error('no scorching plant found');
  })();

  it('rejects the plant without userRequested, and places it with userRequested true', () => {
    const draft = createDraft(lot, 'Draft', idFactory()).design;
    const layout = (userRequested: boolean | undefined): LayoutInput => ({
      beds: [
        {
          name: 'Bed',
          polygon: bedPoly,
          plants: [{ plantId: scorchy.id, count: 2, ...(userRequested === undefined ? {} : { userRequested }) }],
        },
      ],
    });
    // The plant scorches in this bed (found above with check_design), so apply_layout rejects it unnamed.
    expect(applyLayout(draft, layout(undefined), catalogue, idFactory, YEAR).ok).toBe(false);
    const placed = applyLayout(draft, layout(true), catalogue, idFactory, YEAR);
    expect(placed.ok, placed.ok ? '' : placed.message).toBe(true);
    if (placed.ok) expect(placed.design.plantPlacements.length).toBe(2);
  });
});
