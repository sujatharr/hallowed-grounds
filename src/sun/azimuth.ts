/**
 * suncalc returns azimuth in radians measured from south towards west.
 * Convert it to compass degrees clockwise from north, in [0, 360).
 * This is the only place the conversion happens.
 */
export function suncalcAzimuthToCompass(azimuthRad: number): number {
  const degrees = (azimuthRad * 180) / Math.PI;
  const x = degrees + 180;
  return ((x % 360) + 360) % 360;
}
