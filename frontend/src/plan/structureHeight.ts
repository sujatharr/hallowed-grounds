// Frontend copy of the default structure heights. Keep in sync by hand with
// src/structureHeight.ts (repo root). Do not import from that file.
// Pure logic: no React.

export const DEFAULT_HEIGHTS: Readonly<Record<string, number>> = {
  house: 5,
  shed: 2.5,
  fence: 1.8,
  glasshouse: 2.5,
  shade_house: 2.5,
  netted_enclosure: 2,
  water_tank: 2,
  compost_bin: 1,
  seating: 0.5,
  patio: 0,
  path: 0,
  pool: 0,
  pool_fence: 1.2,
  garage: 3,
  deck: 0.3,
  gazebo: 2.7,
  louvred_roof: 2.7,
  lawn: 0,
};

/** Default height in metres for a type; 0 for an unknown type. */
export function defaultHeightFor(type: string): number {
  return Object.hasOwn(DEFAULT_HEIGHTS, type) ? DEFAULT_HEIGHTS[type] : 0;
}

/** Effective height in metres: explicit height, else the type default, else 0. */
export function resolveHeight(s: { type: string; height?: number }): number {
  if (s.height !== undefined) return s.height;
  return defaultHeightFor(s.type);
}
