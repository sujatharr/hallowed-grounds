import { describe, expect, it } from 'vitest';
import { BRISBANE } from './location.js';
import { utcOffsetHours } from './utcOffset.js';

describe('utcOffsetHours', () => {
  it('gives 10 for Brisbane', () => {
    expect(utcOffsetHours({ ...BRISBANE, fallback: false })).toBe(10);
  });
  it('gives lon / 15 for a non-Brisbane Location', () => {
    expect(utcOffsetHours({ lat: -31.95, lon: 115.86, fallback: false })).toBeCloseTo(115.86 / 15, 9);
    expect(utcOffsetHours({ lat: -33.87, lon: 151.21, fallback: false })).toBeCloseTo(151.21 / 15, 9);
  });
});
