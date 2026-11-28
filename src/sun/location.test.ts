import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { BRISBANE, locationForPostcode } from './location.js';

const pad = (n: number): string => String(n).padStart(4, '0');

const CAPITALS = {
  Sydney: { lat: -33.87, lon: 151.21 },
  Canberra: { lat: -35.28, lon: 149.13 },
  Melbourne: { lat: -37.81, lon: 144.96 },
  Adelaide: { lat: -34.93, lon: 138.6 },
  Perth: { lat: -31.95, lon: 115.86 },
  Hobart: { lat: -42.88, lon: 147.33 },
  Darwin: { lat: -12.46, lon: 130.84 },
};

// Non-Queensland ranges from Requirement 3.2.
const OTHER_RANGES: { name: keyof typeof CAPITALS; min: number; max: number }[] = [
  { name: 'Darwin', min: 800, max: 999 },
  { name: 'Canberra', min: 2600, max: 2618 },
  { name: 'Canberra', min: 2900, max: 2920 },
  { name: 'Sydney', min: 1000, max: 2599 },
  { name: 'Sydney', min: 2619, max: 2899 },
  { name: 'Sydney', min: 2921, max: 2999 },
  { name: 'Melbourne', min: 3000, max: 3999 },
  { name: 'Melbourne', min: 8000, max: 8999 },
  { name: 'Adelaide', min: 5000, max: 5999 },
  { name: 'Perth', min: 6000, max: 6999 },
  { name: 'Hobart', min: 7000, max: 7999 },
];

describe('locationForPostcode property tests', () => {
  it('Feature: plants-and-sun, Property 10: Brisbane postcode range resolves to Brisbane', () => {
    // **Validates: Requirements 3.1, 3.6**
    fc.assert(
      fc.property(fc.integer({ min: 4000, max: 4179 }), (n) => {
        const loc = locationForPostcode(pad(n));
        expect(loc.lat).toBe(BRISBANE.lat);
        expect(loc.lon).toBe(BRISBANE.lon);
        expect(loc.fallback).toBe(false);
        expect(loc.lat).toBeGreaterThan(-28);
        expect(loc.lat).toBeLessThan(-26);
        expect(loc.lon).toBeGreaterThan(152);
        expect(loc.lon).toBeLessThan(154);
      }),
      { numRuns: 100 },
    );
  });

  it("Feature: plants-and-sun, Property 11: Other state postcode ranges resolve to that state's capital", () => {
    // **Validates: Requirements 3.2**
    fc.assert(
      fc.property(
        fc.constantFrom(...OTHER_RANGES).chain((r) =>
          fc.record({ r: fc.constant(r), n: fc.integer({ min: r.min, max: r.max }) }),
        ),
        ({ r, n }) => {
          const loc = locationForPostcode(pad(n));
          expect(loc).toEqual({ ...CAPITALS[r.name], fallback: false });
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Feature: plants-and-sun, Property 12: Unrecognised postcodes fall back to Brisbane, flagged', () => {
    // **Validates: Requirements 3.3, 17.8**
    const unknownFourDigit = fc.integer({ min: 0, max: 799 }).map(pad);
    const notFourDigits = fc
      .string({ maxLength: 8 })
      .filter((s) => !/^[0-9]{4}$/.test(s));
    fc.assert(
      fc.property(fc.oneof(unknownFourDigit, notFourDigits), (pc) => {
        expect(locationForPostcode(pc)).toEqual({
          lat: BRISBANE.lat,
          lon: BRISBANE.lon,
          fallback: true,
        });
      }),
      { numRuns: 100 },
    );
  });
});

describe('locationForPostcode unit tests', () => {
  it('4000 and 4179 give Brisbane', () => {
    for (const pc of ['4000', '4179']) {
      expect(locationForPostcode(pc)).toEqual({ ...BRISBANE, fallback: false });
    }
  });

  it.each([
    ['2000', 'Sydney'],
    ['2600', 'Canberra'],
    ['3000', 'Melbourne'],
    ['5000', 'Adelaide'],
    ['6000', 'Perth'],
    ['7000', 'Hobart'],
    ['0800', 'Darwin'],
  ] as const)('postcode %s gives %s', (pc, city) => {
    expect(locationForPostcode(pc)).toEqual({ ...CAPITALS[city], fallback: false });
  });

  it('an unrecognised postcode falls back to Brisbane, flagged', () => {
    expect(locationForPostcode('0000')).toEqual({ ...BRISBANE, fallback: true });
    expect(locationForPostcode('abcd')).toEqual({ ...BRISBANE, fallback: true });
  });
});
