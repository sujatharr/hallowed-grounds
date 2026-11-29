import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { JsonPlantCatalogue } from './jsonPlantCatalogue.js';
import { FORMS } from './types.js';
import type { Category, Plant, PlantSearchQuery, SunClass, Tag, WaterNeed } from './types.js';

const CATEGORIES: Category[] = ['herb', 'vegetable', 'fruit', 'flowering', 'native', 'shrub', 'groundcover', 'shade'];
const TAGS: Tag[] = ['fragrant', 'flowering', 'fruiting', 'edible', 'bee_friendly', 'bird_friendly', 'native'];
const SUNS: SunClass[] = ['full', 'part', 'shade'];
const WATERS: WaterNeed[] = ['low', 'medium', 'high'];

const NUM_RUNS = 100;

const idArb = fc
  .array(fc.constantFrom(...'abcdefghij0123456789_'.split('')), { minLength: 1, maxLength: 8 })
  .map((a) => a.join(''));
const nameArb = fc
  .array(fc.constantFrom(...'abcdefgh'.split('')), { minLength: 1, maxLength: 10 })
  .map((a) => a.join(''));
const urlArb = fc.constantFrom('a', 'bc', 'gov').map((h) => `https://${h}.example.com/x`);
const posNum = fc.double({ min: 0.1, max: 10, noNaN: true });

/** A Plant satisfying every validatePlant rule. */
const plantArb: fc.Arbitrary<Plant> = fc
  .record({
    id: idArb,
    commonName: nameArb,
    botanicalName: nameArb,
    category: fc.constantFrom(...CATEGORIES),
    form: fc.constantFrom(...FORMS),
    otherTags: fc.uniqueArray(fc.constantFrom(...TAGS.filter((t) => t !== 'edible' && t !== 'native'))),
    edible: fc.boolean(),
    nativeTag: fc.boolean(),
    sun: fc.constantFrom(...SUNS),
    water: fc.constantFrom(...WATERS),
    matureSpread: posNum,
    matureHeight: posNum,
    status: fc.constantFrom('toxic', 'non_toxic', 'not_listed'),
    sources: fc.array(urlArb, { minLength: 1, maxLength: 3 }),
  })
  .map((r) => {
    const tags: Tag[] = [...r.otherTags];
    if (r.edible) tags.push('edible');
    if (r.nativeTag || r.category === 'native') tags.push('native');
    return {
      id: r.id,
      commonName: r.commonName,
      botanicalName: r.botanicalName,
      category: r.category,
      form: r.form,
      sun: r.sun,
      matureSpread: r.matureSpread,
      matureHeight: r.matureHeight,
      water: r.water,
      edible: r.edible,
      toxicToPets: { status: r.status, note: 'note', checkedAgainst: 'ASPCA', checkedOn: '2025-01-31' },
      possumFavourite: false,
      brisbaneNotes: 'note',
      sources: r.status === 'not_listed' ? r.sources : [...r.sources, 'https://www.aspca.org/pet-care/x'],
      verified: true,
      tags,
    } as Plant;
  });

const plantsArb = fc.uniqueArray(plantArb, { selector: (p) => p.id, maxLength: 15 });

const queryArb: fc.Arbitrary<PlantSearchQuery> = fc
  .record(
    {
      sun: fc.constantFrom(...SUNS),
      category: fc.constantFrom(...CATEGORIES),
      tags: fc.uniqueArray(fc.constantFrom(...TAGS), { maxLength: 3 }),
      petSafe: fc.boolean(),
      edible: fc.boolean(),
      native: fc.boolean(),
      lowWater: fc.boolean(),
      maxSpread: posNum,
    },
    { requiredKeys: [] },
  );

/** Independent reference for Requirement 2.4. Boolean filters constrain only when true. */
function matches(p: Plant, q: PlantSearchQuery): boolean {
  return (
    (q.sun === undefined || p.sun === q.sun) &&
    (q.category === undefined || p.category === q.category) &&
    (q.tags === undefined || q.tags.every((t) => p.tags.includes(t))) &&
    (q.petSafe !== true || p.toxicToPets.status === 'non_toxic') &&
    (q.edible !== true || p.edible) &&
    (q.native !== true || p.tags.includes('native')) &&
    (q.lowWater !== true || p.water === 'low') &&
    (q.maxSpread === undefined || p.matureSpread <= q.maxSpread)
  );
}

const byId = (a: Plant, b: Plant) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

// Each breaker invalidates exactly one field of a valid Plant.
const breakers: Array<[string, (p: Plant) => unknown]> = [
  ['commonName', (p) => ({ ...p, commonName: '' })],
  ['botanicalName', (p) => ({ ...p, botanicalName: '  ' })],
  ['category', (p) => ({ ...p, category: 'tree' })],
  ['sun', (p) => ({ ...p, sun: 'blazing' })],
  ['water', (p) => ({ ...p, water: 'oceanic' })],
  ['matureSpread', (p) => ({ ...p, matureSpread: 0 })],
  ['matureHeight', (p) => ({ ...p, matureHeight: -1 })],
  ['edible', (p) => ({ ...p, edible: 'yes' })],
  ['toxicToPets.note', (p) => ({ ...p, toxicToPets: { ...p.toxicToPets, note: '' } })],
  ['sources', (p) => ({ ...p, sources: ['http://insecure.example.com'] })],
];

describe('JsonPlantCatalogue properties', () => {
  // Feature: plants-and-sun, Property 5: Startup validation names the first invalid Plant
  // **Validates: Requirements 1.16**
  it('Property 5: constructor throws naming the invalid Plant id and field', () => {
    fc.assert(
      fc.property(
        plantsArb,
        plantArb,
        fc.nat(),
        fc.integer({ min: 0, max: breakers.length - 1 }),
        (valid, candidate, pos, bi) => {
          const others = valid.filter((p) => p.id !== candidate.id);
          const [field, breakIt] = breakers[bi];
          const bad = breakIt(candidate);
          const at = pos % (others.length + 1);
          const input = [...others.slice(0, at), bad, ...others.slice(at)] as Plant[];
          let message = '';
          try {
            new JsonPlantCatalogue(input);
          } catch (e) {
            message = (e as Error).message;
          }
          expect(message).toContain(`"${candidate.id}"`);
          expect(message).toContain(`"${field}"`);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: plants-and-sun, Property 6: getPlant round-trips through searchPlants
  // **Validates: Requirements 2.8**
  it('Property 6: every searchPlants result is returned by getPlant', () => {
    fc.assert(
      fc.property(plantsArb, queryArb, (plants, query) => {
        const cat = new JsonPlantCatalogue(plants);
        for (const p of cat.searchPlants(query)) {
          expect(cat.getPlant(p.id)).toEqual(p);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: plants-and-sun, Property 7: getPlant resolves exactly the catalogue's ids
  // **Validates: Requirements 2.2, 2.3**
  it('Property 7: getPlant returns the Plant for a known id and undefined otherwise', () => {
    fc.assert(
      fc.property(plantsArb, idArb, (plants, probe) => {
        const cat = new JsonPlantCatalogue(plants);
        for (const p of plants) expect(cat.getPlant(p.id)).toEqual(p);
        const expected = plants.find((p) => p.id === probe);
        expect(cat.getPlant(probe)).toEqual(expected);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: plants-and-sun, Property 8: searchPlants matches every query field, both ways
  // **Validates: Requirements 2.4**
  it('Property 8: searchPlants returns exactly the Plants matching every query field', () => {
    fc.assert(
      fc.property(plantsArb, queryArb, (plants, query) => {
        const cat = new JsonPlantCatalogue(plants);
        const result = cat.searchPlants(query);
        const expected = plants.filter((p) => matches(p, query)).sort(byId);
        expect(result.map((p) => p.id)).toEqual(expected.map((p) => p.id));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: plants-and-sun, Property 9: Empty query returns everything in id order
  // **Validates: Requirements 2.5**
  it('Property 9: searchPlants({}) returns every Plant ordered by id', () => {
    fc.assert(
      fc.property(plantsArb, (plants) => {
        const cat = new JsonPlantCatalogue(plants);
        const result = cat.searchPlants({});
        expect(result).toEqual([...plants].sort(byId));
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('JsonPlantCatalogue petSafe', () => {
  // **Validates: Requirements 2.4, 17.16**
  it('petSafe true excludes both toxic and not_listed Plants', () => {
    const mk = (id: string, status: 'toxic' | 'non_toxic' | 'not_listed'): Plant =>
      ({
        id,
        commonName: id,
        botanicalName: id,
        category: 'herb',
        form: 'herb',
        sun: 'full',
        matureSpread: 1,
        matureHeight: 1,
        water: 'low',
        edible: false,
        toxicToPets: { status, note: 'note', checkedAgainst: 'ASPCA', checkedOn: '2025-01-31' },
        possumFavourite: false,
        brisbaneNotes: 'note',
        sources: status === 'not_listed' ? ['https://a.example.com/x'] : ['https://a.example.com/x', 'https://www.aspca.org/x'],
        verified: true,
        tags: [],
      }) as Plant;
    const cat = new JsonPlantCatalogue([mk('a_toxic', 'toxic'), mk('b_safe', 'non_toxic'), mk('c_unlisted', 'not_listed')]);
    expect(cat.searchPlants({ petSafe: true }).map((p) => p.id)).toEqual(['b_safe']);
    expect(cat.searchPlants({ petSafe: false }).map((p) => p.id)).toEqual(['a_toxic', 'b_safe', 'c_unlisted']);
  });
});
