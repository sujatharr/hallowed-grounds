import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compassToPage } from './pageDirection.js';

describe('compassToPage', () => {
  // Feature: plants-and-sun, Property 14: Compass-to-page conversion is the stated formula and round-trips
  // **Validates: Requirements 4.3, 4.4, 4.5, 4.9**
  it('equals (azimuth + northAngle) mod 360 and round-trips', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 359 }), fc.integer({ min: 0, max: 359 }), (az, north) => {
        const page = compassToPage(az, north);
        expect(page).toBe((az + north) % 360);
        expect(((page - north) % 360 + 360) % 360).toBe(az);
      }),
      { numRuns: 200 },
    );
  });

  // Requirement 17.13
  it('northAngle 0, azimuth 0 is the top of the page (0)', () => {
    expect(compassToPage(0, 0)).toBe(0);
  });
  it('northAngle 90, azimuth 0 is the right (90)', () => {
    expect(compassToPage(0, 90)).toBe(90);
  });
  it('northAngle 90, azimuth 90 is the bottom (180)', () => {
    expect(compassToPage(90, 90)).toBe(180);
  });
  it('northAngle 90, azimuth 180 is the left (270)', () => {
    expect(compassToPage(180, 90)).toBe(270);
  });
});
