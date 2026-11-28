import fc from 'fast-check';
import SunCalc from 'suncalc';
import { describe, expect, it } from 'vitest';
import { suncalcAzimuthToCompass } from './azimuth.js';
import { BRISBANE } from './location.js';
import type { Location } from './location.js';
import { defaultAnalysisDates, sampleSunDay } from './sunPosition.js';
import { utcOffsetHours } from './utcOffset.js';

const locationArb: fc.Arbitrary<Location> = fc.oneof(
  fc.constant<Location>({ lat: BRISBANE.lat, lon: BRISBANE.lon, fallback: false }),
  fc.record({
    lat: fc.double({ min: -44, max: -10, noNaN: true, noDefaultInfinity: true }),
    lon: fc.double({ min: 112, max: 154, noNaN: true, noDefaultInfinity: true }),
    fallback: fc.boolean(),
  }),
);

// month is 0-based; days 1..28 are valid in every month.
const dateArb = fc.record({
  year: fc.integer({ min: 2000, max: 2100 }),
  month: fc.integer({ min: 0, max: 11 }),
  day: fc.integer({ min: 1, max: 28 }),
});

describe('sampleSunDay properties', () => {
  // Feature: plants-and-sun, Property 13: A day yields 48 samples with sun-up matching altitude
  // **Validates: Requirements 4.1, 4.2**
  it('returns 48 samples, azimuth in [0, 360), sunUp iff altitude > 0', () => {
    fc.assert(
      fc.property(locationArb, dateArb, (location, date) => {
        const samples = sampleSunDay(location, date);
        expect(samples).toHaveLength(48);
        samples.forEach((s, i) => {
          expect(s.minutesFromMidnight).toBe(i * 30);
          expect(s.azimuthDeg).toBeGreaterThanOrEqual(0);
          expect(s.azimuthDeg).toBeLessThan(360);
          expect(s.sunUp).toBe(s.altitudeDeg > 0);
        });
      }),
      { numRuns: 100 },
    );
  });

  // Feature: plants-and-sun, Property 55: Samples cover the local day at the Location
  // **Validates: Requirements 4.1, 4.2**
  it('samples the instant local midnight + i * 30 minutes', () => {
    fc.assert(
      fc.property(locationArb, dateArb, (location, date) => {
        const samples = sampleSunDay(location, date);
        const localMidnightMs =
          Date.UTC(date.year, date.month, date.day) - utcOffsetHours(location) * 3_600_000;
        samples.forEach((s, i) => {
          expect(s.minutesFromMidnight).toBe(i * 30);
          const pos = SunCalc.getPosition(
            new Date(localMidnightMs + i * 30 * 60_000),
            location.lat,
            location.lon,
          );
          expect(s.altitudeDeg).toBeCloseTo((pos.altitude * 180) / Math.PI, 9);
          expect(s.azimuthDeg).toBeCloseTo(suncalcAzimuthToCompass(pos.azimuth), 9);
        });
      }),
      { numRuns: 100 },
    );
  });

  it('uses UTC+10 for Brisbane and lon / 15 elsewhere', () => {
    expect(utcOffsetHours({ lat: BRISBANE.lat, lon: BRISBANE.lon, fallback: false })).toBe(10);
    fc.assert(
      fc.property(locationArb, (location) => {
        const isBrisbane = location.lat === BRISBANE.lat && location.lon === BRISBANE.lon;
        expect(utcOffsetHours(location)).toBe(isBrisbane ? 10 : location.lon / 15);
      }),
      { numRuns: 100 },
    );
  });
});

describe('defaultAnalysisDates properties', () => {
  // Feature: plants-and-sun, Property 15: Default Analysis_Dates are fixed, for any year
  // **Validates: Requirements 4.6, 4.7**
  it('returns 21 Dec, 21 Mar, 21 Jun of the year in order', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1900, max: 2200 }), (year) => {
        expect(defaultAnalysisDates(year)).toEqual([
          { year, month: 11, day: 21 },
          { year, month: 2, day: 21 },
          { year, month: 5, day: 21 },
        ]);
      }),
      { numRuns: 100 },
    );
  });
});
