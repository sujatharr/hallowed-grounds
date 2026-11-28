import fc from 'fast-check';
import { describe, it } from 'vitest';
import { expect } from 'vitest';
import { suncalcAzimuthToCompass } from './azimuth.js';

describe('suncalcAzimuthToCompass properties', () => {
  // Feature: plants-and-sun, Property 54: suncalc azimuth converts to a compass bearing in range
  // **Validates: Requirements 4.2**
  it('returns a value in [0, 360) equal to the normalised (degrees + 180)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -100, max: 100, noNaN: true, noDefaultInfinity: true }),
        (az) => {
          const out = suncalcAzimuthToCompass(az);
          expect(out).toBeGreaterThanOrEqual(0);
          expect(out).toBeLessThan(360);
          const expected = ((((az * 180) / Math.PI + 180) % 360) + 360) % 360;
          expect(out).toBeCloseTo(expected, 9);
        },
      ),
      { numRuns: 200 },
    );
  });
});
