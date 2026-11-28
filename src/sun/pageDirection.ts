/**
 * Convert a compass bearing (degrees clockwise from north) into a page angle
 * (degrees clockwise from the top of the page), given the lot's northAngle.
 */
export function compassToPage(azimuthDeg: number, northAngleDeg: number): number {
  const x = azimuthDeg + northAngleDeg;
  return ((x % 360) + 360) % 360;
}
