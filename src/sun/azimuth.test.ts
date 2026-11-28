import { describe, expect, it } from 'vitest';
import { suncalcAzimuthToCompass } from './azimuth.js';

describe('suncalcAzimuthToCompass', () => {
  it('maps 0 (south) to 180', () => {
    expect(suncalcAzimuthToCompass(0)).toBeCloseTo(180, 9);
  });
  it('maps pi/2 (west) to 270', () => {
    expect(suncalcAzimuthToCompass(Math.PI / 2)).toBeCloseTo(270, 9);
  });
  it('maps pi (north) to 0', () => {
    const v = suncalcAzimuthToCompass(Math.PI);
    expect(Math.min(v, 360 - v)).toBeCloseTo(0, 9);
  });
  it('maps -pi/2 (east) to 90', () => {
    expect(suncalcAzimuthToCompass(-Math.PI / 2)).toBeCloseTo(90, 9);
  });
});
