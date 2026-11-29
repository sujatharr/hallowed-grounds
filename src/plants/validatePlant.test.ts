import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { validatePlant, isAspcaUrl } from './validatePlant.js';
import { FORMS } from './types.js';
import type { Category, Tag } from './types.js';

const CATEGORIES: Category[] = ['herb', 'vegetable', 'fruit', 'flowering', 'native', 'shrub', 'groundcover', 'shade'];
const TAGS: Tag[] = ['fragrant', 'flowering', 'fruiting', 'edible', 'bee_friendly', 'bird_friendly', 'native'];

const NUM_RUNS = 100;

const idArb = fc.array(fc.constantFrom(...'abcdefghij0123456789_'.split('')), { minLength: 1, maxLength: 20 }).map((a) => a.join(''));
const nameArb = fc.array(fc.constantFrom(...'AbcdeFghij kl'.replace(' ','x').split('')), { minLength: 1, maxLength: 20 }).map((a) => a.join(''));
const urlArb = fc
  .constantFrom('a', 'bc', 'plants', 'aspca', 'gov')
  .chain((host) => fc.constantFrom('', 'x', 'p/1', 'list').map((path) => `https://${host}.example.com/${path}`));
const aspcaUrlArb = fc.constantFrom('https://www.aspca.org/pet-care/x', 'https://aspca.org/plants/y');
const petStatusArb = fc.constantFrom('toxic', 'non_toxic', 'not_listed');
const posNum = fc.double({ min: 0.01, max: 50, noNaN: true });
const pad = (n: number, w: number) => String(n).padStart(w, '0');
/** A real calendar date as YYYY-MM-DD (day capped by the real month length, leap years included). */
const realDateArb = fc
  .tuple(fc.integer({ min: 1900, max: 2100 }), fc.integer({ min: 1, max: 12 }), fc.integer({ min: 1, max: 31 }))
  .map(([y, m, d]) => {
    const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${pad(y, 4)}-${pad(m, 2)}-${pad(Math.min(d, dim), 2)}`;
  });
/** Strings that look like dates but are not real YYYY-MM-DD calendar dates. */
const badDateArb = fc.constantFrom(
  '2025-02-30',
  '2025-13-01',
  '2025-00-10',
  '2025-04-31',
  '2023-02-29',
  '2025-01-00',
  '2025-01-32',
  '25-01-01',
  '2025-1-1',
  '31/01/2025',
  '2025/01/31',
  '20250131',
  '2025-01-31T00:00:00Z',
  ' 2025-01-31',
  '',
  'today',
);

/** Generates a Plant that satisfies every rule (including edible and native consistency). */
const validPlantArb = fc
  .record({
    id: idArb,
    commonName: nameArb,
    botanicalName: nameArb,
    category: fc.constantFrom(...CATEGORIES),
    form: fc.constantFrom(...FORMS),
    otherTags: fc.uniqueArray(fc.constantFrom(...TAGS.filter((t) => t !== 'edible' && t !== 'native'))),
    edible: fc.boolean(),
    nativeTag: fc.boolean(),
    sun: fc.constantFrom('full', 'part', 'shade'),
    water: fc.constantFrom('low', 'medium', 'high'),
    matureSpread: posNum,
    matureHeight: posNum,
    status: petStatusArb,
    aspca: aspcaUrlArb,
    note: fc.array(fc.constantFrom(...'abcdefghij'.split('')), { minLength: 1, maxLength: 200 }).map((a) => a.join('')),
    checkedOn: realDateArb,
    sources: fc.array(urlArb, { minLength: 1, maxLength: 4 }),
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
      toxicToPets: { status: r.status, note: r.note, checkedAgainst: 'ASPCA', checkedOn: r.checkedOn },
      possumFavourite: false,
      brisbaneNotes: 'note',
      sources: r.status === 'not_listed' ? r.sources : [...r.sources, r.aspca],
      verified: true,
      tags,
    };
  });

type Obj = Record<string, unknown>;
const tox = (p: Obj) => p.toxicToPets as Obj;

/** Each mutation turns a valid Plant into one that breaks exactly one shape rule of Property 1. */
const breakers: Array<[string, (p: Obj) => Obj]> = [
  ['id uppercase', (p) => ({ ...p, id: 'Bad-Id' })],
  ['id empty', (p) => ({ ...p, id: '' })],
  ['commonName empty', (p) => ({ ...p, commonName: '' })],
  ['botanicalName blank', (p) => ({ ...p, botanicalName: '   ' })],
  ['category invalid', (p) => ({ ...p, category: 'tree' })],
  ['form invalid', (p) => ({ ...p, form: 'tree' })],
  ['form missing', (p) => ({ ...p, form: undefined })],
  ['tags invalid value', (p) => ({ ...p, tags: [...(p.tags as string[]), 'spooky'] })],
  ['tags duplicate', (p) => ({ ...p, tags: [...(p.tags as string[]), 'fragrant', 'fragrant'] })],
  ['tags not array', (p) => ({ ...p, tags: 'edible' })],
  ['sun invalid', (p) => ({ ...p, sun: 'moon' })],
  ['water invalid', (p) => ({ ...p, water: 'flood' })],
  ['spread zero', (p) => ({ ...p, matureSpread: 0 })],
  ['spread negative', (p) => ({ ...p, matureSpread: -1 })],
  ['spread NaN', (p) => ({ ...p, matureSpread: NaN })],
  ['height Infinity', (p) => ({ ...p, matureHeight: Infinity })],
  ['height string', (p) => ({ ...p, matureHeight: '2' })],
  ['toxicToPets missing', (p) => ({ ...p, toxicToPets: undefined })],
  ['status invalid', (p) => ({ ...p, toxicToPets: { ...tox(p), status: 'maybe' } })],
  ['old toxic boolean only', (p) => ({ ...p, toxicToPets: { toxic: false, note: 'x' } })],
  ['note empty', (p) => ({ ...p, toxicToPets: { ...tox(p), note: '' } })],
  ['note too long', (p) => ({ ...p, toxicToPets: { ...tox(p), note: 'a'.repeat(201) } })],
  ['checkedAgainst wrong', (p) => ({ ...p, toxicToPets: { ...tox(p), checkedAgainst: 'RHS' } })],
  ['checkedOn bad format', (p) => ({ ...p, toxicToPets: { ...tox(p), checkedOn: '31/01/2025' } })],
  ['checkedOn not a real date', (p) => ({ ...p, toxicToPets: { ...tox(p), checkedOn: '2025-02-30' } })],
  ['toxic without ASPCA source', (p) => ({ ...p, toxicToPets: { ...tox(p), status: 'toxic' }, sources: ['https://a.example.com/x'] })],
  ['sources empty', (p) => ({ ...p, sources: [] })],
  ['sources http', (p) => ({ ...p, sources: ['http://example.com/a'] })],
  ['sources relative', (p) => ({ ...p, sources: ['/a/b'] })],
  ['sources non-string', (p) => ({ ...p, sources: [42] })],
];

describe('validatePlant properties', () => {
  // Feature: plants-and-sun, Property 1: Plant validator accepts only well-shaped Plants
  // **Validates: Requirements 1.5, 1.10, 1.11, 1.12, 1.17, 17.15**
  it('Property 1: rejects any note outside 1 to 200 characters and accepts any inside it', () => {
    fc.assert(
      fc.property(validPlantArb, fc.integer({ min: 0, max: 400 }), (plant, len) => {
        const note = 'n'.repeat(len);
        const result = validatePlant({ ...plant, toxicToPets: { ...plant.toxicToPets, note } });
        expect(result.ok).toBe(len >= 1 && len <= 200);
        if (!result.ok) expect(result.field).toBe('toxicToPets.note');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Property 1: checkedAgainst must be exactly "ASPCA"', () => {
    fc.assert(
      fc.property(validPlantArb, fc.oneof(fc.string(), fc.constantFrom('aspca', 'ASPCA ', 'RHS'), fc.integer(), fc.constant(undefined)), (plant, v) => {
        const result = validatePlant({ ...plant, toxicToPets: { ...plant.toxicToPets, checkedAgainst: v } });
        expect(result.ok).toBe(v === 'ASPCA');
        if (!result.ok) expect(result.field).toBe('toxicToPets.checkedAgainst');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Property 1: checkedOn must be a real calendar date', () => {
    fc.assert(
      fc.property(validPlantArb, fc.oneof(realDateArb.map((d) => [d, true] as const), badDateArb.map((d) => [d, false] as const)), (plant, [d, good]) => {
        const result = validatePlant({ ...plant, toxicToPets: { ...plant.toxicToPets, checkedOn: d } });
        expect(result.ok).toBe(good);
        if (!result.ok) expect(result.field).toBe('toxicToPets.checkedOn');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Property 1: status must be one of toxic, non_toxic, not_listed', () => {
    fc.assert(
      fc.property(validPlantArb, fc.oneof(petStatusArb, fc.string(), fc.boolean()), (plant, status) => {
        const result = validatePlant({ ...plant, toxicToPets: { ...plant.toxicToPets, status }, sources: [...plant.sources, 'https://www.aspca.org/x'] });
        expect(result.ok).toBe(status === 'toxic' || status === 'non_toxic' || status === 'not_listed');
        if (!result.ok) expect(result.field).toBe('toxicToPets.status');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Property 1: accepts every well-shaped Plant', () => {
    fc.assert(
      fc.property(validPlantArb, (plant) => {
        expect(validatePlant(plant)).toEqual({ ok: true });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Property 1: rejects a Plant with any one shape rule broken, naming a field', () => {
    fc.assert(
      fc.property(validPlantArb, fc.constantFrom(...breakers), (plant, [, brk]) => {
        const result = validatePlant(brk(plant as unknown as Obj));
        expect(result.ok).toBe(false);
        if (!result.ok) {
          expect(result.field.length).toBeGreaterThan(0);
          expect(result.message.length).toBeGreaterThan(0);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Property 1: rejects non-object candidates', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(null), fc.constant(undefined), fc.string(), fc.double(), fc.boolean(), fc.array(fc.anything())),
        (c) => {
          expect(validatePlant(c).ok).toBe(false);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: plants-and-sun, Property 2: Pet status determines whether an ASPCA source is required
  // **Validates: Requirements 1.5, 1.10, 1.11, 1.12, 1.17, 17.15**
  it('Property 2: toxic and non_toxic are accepted iff an ASPCA source exists; not_listed either way', () => {
    fc.assert(
      fc.property(
        validPlantArb,
        petStatusArb,
        fc.array(fc.oneof(urlArb, aspcaUrlArb), { minLength: 1, maxLength: 4 }),
        (plant, status, sources) => {
          const result = validatePlant({ ...plant, toxicToPets: { ...plant.toxicToPets, status }, sources });
          const hasAspca = sources.some(isAspcaUrl);
          expect(result.ok).toBe(status === 'not_listed' ? true : hasAspca);
          if (!result.ok) expect(result.field).toBe('sources');
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('Property 2: toxic Plant with an empty-string source is rejected', () => {
    fc.assert(
      fc.property(validPlantArb, (plant) => {
        const candidate = { ...plant, toxicToPets: { ...plant.toxicToPets, status: 'toxic' }, sources: [''] };
        expect(validatePlant(candidate).ok).toBe(false);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: plants-and-sun, Property 3: Edible tag matches the edible field
  // **Validates: Requirements 1.14**
  it('Property 3: rejected iff the edible tag presence differs from the edible field', () => {
    fc.assert(
      fc.property(validPlantArb, fc.boolean(), fc.boolean(), (plant, edible, hasTag) => {
        const base = plant.tags.filter((t) => t !== 'edible');
        const tags = hasTag ? [...base, 'edible'] : base;
        const result = validatePlant({ ...plant, edible, tags });
        expect(result.ok).toBe(edible === hasTag);
        if (!result.ok) expect(result.field).toBe('tags');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: plants-and-sun, Property 4: Native category implies the native tag
  // **Validates: Requirements 1.15**
  it('Property 4: a native-category Plant is accepted only if tags include native', () => {
    fc.assert(
      fc.property(validPlantArb, fc.boolean(), (plant, hasNative) => {
        const base = plant.tags.filter((t) => t !== 'native');
        const tags = hasNative ? [...base, 'native'] : base;
        const result = validatePlant({ ...plant, category: 'native', tags });
        expect(result.ok).toBe(hasNative);
        if (!result.ok) expect(result.field).toBe('tags');
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('not_listed sources', () => {
  it('accepts a not_listed Plant with or without an ASPCA source', () => {
    const base = { ...fc.sample(validPlantArb, 1)[0] } as unknown as Obj;
    const t = { ...tox(base), status: 'not_listed' };
    expect(validatePlant({ ...base, toxicToPets: t, sources: ['https://a.example.com/x'] }).ok).toBe(true);
    expect(validatePlant({ ...base, toxicToPets: t, sources: ['https://www.aspca.org/x'] }).ok).toBe(true);
  });
});

describe('isAspcaUrl', () => {
  it('accepts https aspca hosts only', () => {
    expect(isAspcaUrl('https://www.aspca.org/a')).toBe(true);
    expect(isAspcaUrl('https://aspca.org/a')).toBe(true);
    expect(isAspcaUrl('http://www.aspca.org/a')).toBe(false);
    expect(isAspcaUrl('https://www.aspca.org/x')).toBe(true);
    expect(isAspcaUrl('https://aspca.org/x')).toBe(true);
    expect(isAspcaUrl('http://www.aspca.org/x')).toBe(false);
    expect(isAspcaUrl('https://aspca.org.example.com/x')).toBe(false);
    expect(isAspcaUrl('https://notaspca.org/x')).toBe(false);
    expect(isAspcaUrl('https://evil-aspca.org/a')).toBe(false);
    expect(isAspcaUrl('https://aspca.org.evil.com/a')).toBe(false);
    expect(isAspcaUrl('nope')).toBe(false);
  });
});
