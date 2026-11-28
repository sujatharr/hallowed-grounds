import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildShoppingList, type PlantNames } from './shoppingList';

const idArb = fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f', 'g');
const placementsArb = fc.array(idArb.map((plantId) => ({ plantId })), { maxLength: 40 });
const namesArb: fc.Arbitrary<PlantNames> = fc.dictionary(
  idArb,
  fc.record({ commonName: fc.string({ maxLength: 12 }), botanicalName: fc.string({ maxLength: 12 }) }),
);

describe('buildShoppingList properties', () => {
  // Feature: plants-and-sun, Property 51: Shopping list quantities always sum to the placement count
  // **Validates: Requirements 16.3, 16.4**
  it('quantities sum to the placement count', () => {
    fc.assert(
      fc.property(placementsArb, namesArb, (placements, names) => {
        const rows = buildShoppingList(placements, names);
        const sum = rows.reduce((n, r) => n + r.quantity, 0);
        expect(sum).toBe(placements.length);
        expect(new Set(rows.map((r) => r.plantId)).size).toBe(rows.length);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: plants-and-sun, Property 52: Shopping list rows are ordered by common name
  // **Validates: Requirements 16.5**
  it('rows are ordered by common name', () => {
    fc.assert(
      fc.property(placementsArb, namesArb, (placements, names) => {
        const rows = buildShoppingList(placements, names);
        for (let i = 1; i < rows.length; i++) {
          expect(rows[i - 1].commonName <= rows[i].commonName).toBe(true);
        }
      }),
      { numRuns: 100 },
    );
  });
});

describe('buildShoppingList', () => {
  const plants: PlantNames = {
    basil: { commonName: 'Basil', botanicalName: 'Ocimum basilicum' },
    aloe: { commonName: 'Aloe', botanicalName: 'Aloe vera' },
  };

  it('groups placements by plantId with a quantity', () => {
    const rows = buildShoppingList(
      [{ plantId: 'basil' }, { plantId: 'aloe' }, { plantId: 'basil' }],
      plants,
    );
    expect(rows).toEqual([
      { plantId: 'aloe', commonName: 'Aloe', botanicalName: 'Aloe vera', quantity: 1 },
      { plantId: 'basil', commonName: 'Basil', botanicalName: 'Ocimum basilicum', quantity: 2 },
    ]);
  });

  it('orders rows by common name, not by plantId', () => {
    const rows = buildShoppingList([{ plantId: 'a' }, { plantId: 'b' }], {
      a: { commonName: 'Zinnia', botanicalName: '' },
      b: { commonName: 'Yarrow', botanicalName: '' },
    });
    expect(rows.map((r) => r.commonName)).toEqual(['Yarrow', 'Zinnia']);
  });

  it('returns no rows for no placements', () => {
    expect(buildShoppingList([], plants)).toEqual([]);
  });

  it('falls back to plantId when the name is missing or empty', () => {
    const rows = buildShoppingList([{ plantId: 'mystery' }, { plantId: 'blank' }], {
      blank: { commonName: '', botanicalName: 'Blankus' },
    });
    expect(rows.find((r) => r.plantId === 'mystery')).toMatchObject({
      commonName: 'mystery',
      botanicalName: '',
      quantity: 1,
    });
    expect(rows.find((r) => r.plantId === 'blank')?.commonName).toBe('blank');
  });
});
