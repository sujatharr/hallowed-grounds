import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { suggestPlants, MAX_SUGGESTIONS, type SuggestFilters } from './suggestPlants.js';
import type { Bed, Point } from './types.js';
import type {
  Plant,
  PlantCatalogue,
  PlantSearchQuery,
  SunClass,
  Tag,
} from './plants/types.js';

const RUNS = { numRuns: 100 };

const TAGS: Tag[] = ['fragrant', 'flowering', 'fruiting', 'edible', 'bee_friendly', 'bird_friendly', 'native'];
const BANDS: Record<SunClass, [number, number]> = { full: [6, 24], part: [3, 6], shade: [0, 3] };

/** Independent in-memory catalogue; keeps insertion order so sorting is tested. */
function makeCatalogue(plants: Plant[]): PlantCatalogue {
  return {
    getPlant: (id) => plants.find((p) => p.id === id),
    searchPlants: (q: PlantSearchQuery) =>
      plants.filter(
        (p) =>
          (q.tags === undefined || q.tags.every((t) => p.tags.includes(t))) &&
          !(q.petSafe === true && p.toxicToPets.status !== 'non_toxic') &&
          !(q.edible === true && !p.edible) &&
          !(q.native === true && !p.tags.includes('native')) &&
          !(q.lowWater === true && p.water !== 'low'),
      ),
  };
}

const plantArb = (id: string, spread?: fc.Arbitrary<number>): fc.Arbitrary<Plant> =>
  fc
    .record({
      sun: fc.constantFrom<SunClass>('full', 'part', 'shade'),
      matureSpread: spread ?? fc.integer({ min: 1, max: 40 }).map((n) => n / 4),
      water: fc.constantFrom<'low' | 'medium' | 'high'>('low', 'medium', 'high'),
      edible: fc.boolean(),
      status: fc.constantFrom<'toxic' | 'non_toxic' | 'not_listed'>('toxic', 'non_toxic', 'not_listed'),
      tags: fc.subarray(TAGS),
    })
    .map(
      (r): Plant => ({
        id,
        commonName: `Common ${id}`,
        botanicalName: `Botanica ${id}`,
        category: 'herb',
        form: 'herb',
        sun: r.sun,
        matureSpread: r.matureSpread,
        matureHeight: 1,
        water: r.water,
        edible: r.edible,
        toxicToPets: { status: r.status, note: '', checkedAgainst: 'ASPCA', checkedOn: '2025-01-31' },
        possumFavourite: false,
        brisbaneNotes: '',
        sources: [],
        verified: true,
        tags: r.tags,
      }),
    );

const plantsArb = (maxLen: number, spread?: fc.Arbitrary<number>): fc.Arbitrary<Plant[]> =>
  fc
    .uniqueArray(fc.integer({ min: 0, max: 999 }), { minLength: 0, maxLength: maxLen })
    .chain((ns) => fc.tuple(...ns.map((n) => plantArb(`p${n}`, spread))))
    .map((t) => t as Plant[]);

// Rectangle bed: inscribed diameter is exactly min(w, h).
const rectArb = fc
  .record({ x: fc.integer({ min: 0, max: 10 }), y: fc.integer({ min: 0, max: 10 }), w: fc.integer({ min: 1, max: 12 }), h: fc.integer({ min: 1, max: 12 }) })
  .map(({ x, y, w, h }) => ({
    bed: {
      id: 'bed1',
      name: 'Bed',
      surface: 'mulch',
      polygon: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as Point[],
    } as Bed,
    diameter: Math.min(w, h),
  }));

const hoursArb = fc.integer({ min: 0, max: 48 }).map((n) => n / 2); // 0..24 in half hours

const filtersArb: fc.Arbitrary<SuggestFilters> = fc.record(
  {
    petSafe: fc.boolean(),
    edible: fc.boolean(),
    native: fc.boolean(),
    lowWater: fc.boolean(),
    tags: fc.subarray(TAGS, { maxLength: 3 }),
  },
  { requiredKeys: [] },
);

function satisfies(p: Plant, f: SuggestFilters): boolean {
  return (
    !(f.petSafe && p.toxicToPets.status !== 'non_toxic') &&
    !(f.edible && !p.edible) &&
    !(f.native && !p.tags.includes('native')) &&
    !(f.lowWater && p.water !== 'low') &&
    (f.tags ?? []).every((t) => p.tags.includes(t))
  );
}

const near = (sun: SunClass, h: number): boolean => h >= BANDS[sun][0] - 1 && h <= BANDS[sun][1] + 1;

describe('suggestPlants properties', () => {
  // Feature: plants-and-sun, Property 28: suggest_plants returns only Plants satisfying every active filter
  // **Validates: Requirements 7.7, 7.8, 7.9, 7.10, 7.11**
  it('Property 28: every result satisfies every active filter; adding a filter never adds a plant', () => {
    fc.assert(
      fc.property(plantsArb(10), rectArb, hoursArb, hoursArb, filtersArb, (plants, { bed }, s, w, filters) => {
        const cat = makeCatalogue(plants);
        const result = suggestPlants(bed, s, w, cat, filters);
        for (const r of result) {
          expect(satisfies(cat.getPlant(r.id)!, filters)).toBe(true);
        }
        const base = suggestPlants(bed, s, w, cat, {});
        const baseIds = new Set(base.map((r) => r.id));
        for (const r of result) expect(baseIds.has(r.id)).toBe(true);

        const stricter: SuggestFilters = { ...filters, edible: true, tags: [...(filters.tags ?? []), 'native'] };
        const stricterIds = suggestPlants(bed, s, w, cat, stricter).map((r) => r.id);
        const resultIds = new Set(result.map((r) => r.id));
        for (const id of stricterIds) expect(resultIds.has(id)).toBe(true);
      }),
      RUNS,
    );
  });

  // Feature: plants-and-sun, Property 29: sunFit reflects sun-band proximity within one hour
  // **Validates: Requirements 7.13**
  it('Property 29: good when both hours are near the band, marginal when one, excluded when neither', () => {
    fc.assert(
      fc.property(plantsArb(10, fc.constant(0.25)), rectArb, hoursArb, hoursArb, (plants, { bed }, s, w) => {
        const result = suggestPlants(bed, s, w, makeCatalogue(plants), {});
        for (const p of plants) {
          const count = Number(near(p.sun, s)) + Number(near(p.sun, w));
          const found = result.find((r) => r.id === p.id);
          if (count === 0) expect(found).toBeUndefined();
          else expect(found?.fit.sunFit).toBe(count === 2 ? 'good' : 'marginal');
        }
      }),
      RUNS,
    );
  });

  // Feature: plants-and-sun, Property 30: sizeFit reflects circle containment in the bed
  // **Validates: Requirements 7.14**
  it('Property 30: plants are included with sizeFit fits iff their spread fits the bed', () => {
    fc.assert(
      fc.property(
        plantsArb(10).map((ps) => ps.map((p) => ({ ...p, sun: 'part' as SunClass }))),
        rectArb.filter(() => true),
        (plants, { bed, diameter }) => {
          // Part sun band is 3..6; hours 4.5 are good for every plant, so only size decides.
          // Skip spreads exactly equal to the diameter (numerical boundary of the inscribed-circle search).
          fc.pre(plants.every((p) => p.matureSpread !== diameter));
          const result = suggestPlants(bed, 4.5, 4.5, makeCatalogue(plants), {});
          const expected = plants.filter((p) => p.matureSpread < diameter).map((p) => p.id);
          const returned = new Set(result.map((r) => r.id));
          if (expected.length <= MAX_SUGGESTIONS) {
            expect([...returned].sort()).toEqual([...expected].sort());
          }
          for (const r of result) {
            expect(r.fit.sizeFit).toBe('fits');
            expect(r.matureSpread).toBeLessThan(diameter);
          }
          for (const p of plants) {
            if (p.matureSpread > diameter) expect(returned.has(p.id)).toBe(false);
          }
        },
      ),
      RUNS,
    );
  });

  // Feature: plants-and-sun, Property 31: Suggestions are ordered by score then id, capped at 10
  // **Validates: Requirements 7.15, 7.19, 17.10**
  it('Property 31: sorted by score desc then id asc, at most 10 entries', () => {
    fc.assert(
      fc.property(
        plantsArb(30, fc.constant(0.25)),
        rectArb,
        hoursArb,
        hoursArb,
        filtersArb,
        (plants, { bed }, s, w, filters) => {
          const result = suggestPlants(bed, s, w, makeCatalogue(plants), filters);
          expect(result.length).toBeLessThanOrEqual(MAX_SUGGESTIONS);
          for (const r of result) {
            expect(r.score).toBe(r.fit.sunFit === 'good' ? 100 : 50);
          }
          for (let i = 1; i < result.length; i++) {
            const a = result[i - 1];
            const b = result[i];
            expect(a.score > b.score || (a.score === b.score && a.id < b.id)).toBe(true);
          }
          // The cap keeps the best entries: nothing dropped may outrank anything kept.
          if (result.length === MAX_SUGGESTIONS) {
            const kept = new Set(result.map((r) => r.id));
            const last = result[result.length - 1];
            for (const p of plants) {
              if (kept.has(p.id) || !satisfies(p, filters)) continue;
              const count = Number(near(p.sun, s)) + Number(near(p.sun, w));
              if (count === 0) continue;
              const score = count === 2 ? 100 : 50;
              expect(score < last.score || (score === last.score && p.id > last.id)).toBe(true);
            }
          }
        },
      ),
      RUNS,
    );
  });
});

describe('suggestPlants petSafe', () => {
  // **Validates: Requirements 7.7, 17.10, 17.16**
  it('pet_safe true excludes toxic and not_listed Plants', () => {
    const mk = (id: string, status: 'toxic' | 'non_toxic' | 'not_listed'): Plant => ({
      id,
      commonName: id,
      botanicalName: id,
      category: 'herb',
      form: 'herb',
      sun: 'part',
      matureSpread: 0.5,
      matureHeight: 1,
      water: 'low',
      edible: false,
      toxicToPets: { status, note: 'n', checkedAgainst: 'ASPCA', checkedOn: '2025-01-31' },
      possumFavourite: false,
      brisbaneNotes: '',
      sources: [],
      verified: true,
      tags: [],
    });
    const bed = {
      id: 'bed1',
      name: 'Bed',
      surface: 'mulch',
      polygon: [[0, 0], [4, 0], [4, 4], [0, 4]] as Point[],
    } as Bed;
    const cat = makeCatalogue([mk('a', 'toxic'), mk('b', 'non_toxic'), mk('c', 'not_listed')]);
    expect(suggestPlants(bed, 4.5, 4.5, cat, { petSafe: true }).map((r) => r.id)).toEqual(['b']);
    expect(suggestPlants(bed, 4.5, 4.5, cat, {}).map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
});
