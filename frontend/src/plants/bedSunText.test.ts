import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import type { BedCheck, EnclosureType } from '../api/types';
import { bedSunText, enclosureWord } from './bedSunText';

const TYPES: EnclosureType[] = ['netted_enclosure', 'shade_house', 'glasshouse'];
const WORD: Record<EnclosureType, string> = {
  netted_enclosure: 'netting',
  shade_house: 'shade cloth',
  glasshouse: 'glass',
};

const hours = fc.double({ min: 0, max: 24, noNaN: true });
const enclosureType = fc.constantFrom(...TYPES);

const enclosedBed = fc
  .record({
    summerHours: hours,
    winterHours: hours,
    openSkySummerHours: hours,
    openSkyWinterHours: hours,
    enclosureType,
    transmission: fc.double({ min: 0, max: 1, noNaN: true }),
  })
  .map((f): BedCheck => ({ id: 'b', name: 'Bed', ...f }));

function count(text: string, needle: string): number {
  return text.split(needle).length - 1;
}

describe('enclosureWord', () => {
  it('maps each enclosure type to its word', () => {
    expect(enclosureWord('netted_enclosure')).toBe('netting');
    expect(enclosureWord('shade_house')).toBe('shade cloth');
    expect(enclosureWord('glasshouse')).toBe('glass');
  });
});

describe('bedSunText examples', () => {
  it('formats the netting example with open-sky hours and 90%', () => {
    const bed: BedCheck = {
      id: 'b',
      name: 'Bed',
      summerHours: 12.6,
      winterHours: 6.5,
      openSkySummerHours: 14.0,
      openSkyWinterHours: 7.3,
      enclosureType: 'netted_enclosure',
      transmission: 0.9,
    };
    expect(bedSunText(bed)).toBe(
      'Summer 12.6 h (14.0 h open sky; netting lets through 90%), Winter 6.5 h (7.3 h open sky; netting lets through 90%)',
    );
  });

  it('returns plain text for an open bed', () => {
    expect(bedSunText({ id: 'b', name: 'Bed', summerHours: 12.64, winterHours: 6.5 })).toBe(
      'Summer 12.6 h, Winter 6.5 h',
    );
  });
});

describe('bedSunText properties', () => {
  // Feature: enclosure-transmission, Property 5: The shown percentage is the rounded transmission
  // **Validates: Requirements 5.1, 5.2, 5.3, 5.7**
  it('shows the rounded percentage twice, the reason word and all four hours', () => {
    fc.assert(
      fc.property(enclosedBed, (bed) => {
        const text = bedSunText(bed);
        const pct = Math.round(bed.transmission! * 100);
        expect(count(text, `lets through ${pct}%`)).toBe(2);
        expect(text).toContain(WORD[bed.enclosureType!]);
        for (const h of [
          bed.summerHours,
          bed.winterHours,
          bed.openSkySummerHours!,
          bed.openSkyWinterHours!,
        ]) {
          expect(text).toContain(h.toFixed(1));
        }
      }),
      { numRuns: 100 },
    );
  });

  // Feature: enclosure-transmission, Property 6: Missing or invalid fields fall back to plain text
  // **Validates: Requirements 5.4, 5.5**
  it('falls back to plain text when a field is missing or invalid', () => {
    const corrupt = fc.oneof(
      fc.constantFrom<keyof BedCheck>(
        'openSkySummerHours',
        'openSkyWinterHours',
        'enclosureType',
        'transmission',
      ).map((key) => (bed: BedCheck): BedCheck => {
        const copy = { ...bed };
        delete copy[key];
        return copy;
      }),
      fc
        .constantFrom(NaN, Infinity, -Infinity)
        .map((v) => (bed: BedCheck): BedCheck => ({ ...bed, transmission: v })),
      fc
        .oneof(
          fc.double({ min: 1.0001, max: 1000, noNaN: true }),
          fc.double({ min: -1000, max: -0.0001, noNaN: true }),
        )
        .map((v) => (bed: BedCheck): BedCheck => ({ ...bed, transmission: v })),
      fc
        .constantFrom(NaN, Infinity, -Infinity)
        .map((v) => (bed: BedCheck): BedCheck => ({ ...bed, openSkySummerHours: v })),
      fc
        .constantFrom(NaN, Infinity, -Infinity)
        .map((v) => (bed: BedCheck): BedCheck => ({ ...bed, openSkyWinterHours: v })),
      fc
        .string()
        .filter((s) => !TYPES.includes(s as EnclosureType))
        .map((s) => (bed: BedCheck): BedCheck => ({ ...bed, enclosureType: s as EnclosureType })),
    );

    fc.assert(
      fc.property(enclosedBed, corrupt, (bed, fn) => {
        const broken = fn(bed);
        expect(bedSunText(broken)).toBe(
          `Summer ${broken.summerHours.toFixed(1)} h, Winter ${broken.winterHours.toFixed(1)} h`,
        );
      }),
      { numRuns: 100 },
    );
  });
});
