import npm SunCalc from 'suncalc';
import { describe, expect, it } from 'vitest';
import { suncalcAzimuthToCompass } from './azimuth.js';
import { BRISBANE } from './location.js';

/** Circular distance in degrees between a compass azimuth and north (0). */
function distFromNorth(az: number): number {
  return Math.min(az, 360 - az);
}

function solarNoonPosition(year: number, month: number, day: number) {
  // Midday UTC+10 on the given local date, so suncalc picks the right solar noon.
  const date = new Date(Date.UTC(year, month, day, 2, 0, 0));
  const noon = SunCalc.getTimes(date, BRISBANE.lat, BRISBANE.lon).solarNoon;
  const pos = SunCalc.getPosition(noon, BRISBANE.lat, BRISBANE.lon);
  return {
    altitudeDeg: (pos.altitude * 180) / Math.PI,
    azimuthDeg: suncalcAzimuthToCompass(pos.azimuth),
  };
}

describe('sun position reference values for Brisbane', () => {
  // **Validates: Requirements 4.1, 4.2**
  it('21 December solar noon: altitude about 86 degrees, sun near north', () => {
    const { altitudeDeg, azimuthDeg } = solarNoonPosition(2025, 11, 21);
    expect(Math.abs(altitudeDeg - 86)).toBeLessThanOrEqual(1.5);
    expect(distFromNorth(azimuthDeg)).toBeLessThanOrEqual(20);
  });

  it('21 June solar noon: altitude about 39 degrees, sun due north', () => {
    const { altitudeDeg, azimuthDeg } = solarNoonPosition(2025, 5, 21);
    expect(Math.abs(altitudeDeg - 39)).toBeLessThanOrEqual(1.5);
    expect(distFromNorth(azimuthDeg)).toBeLessThanOrEqual(5);
  });
});
