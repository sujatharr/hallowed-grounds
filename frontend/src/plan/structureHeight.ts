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
};

/** Effective height in metres: explicit height, else the type default, else 0. */
export function resolveHeight(s: { type: string; height?: number }): number {
  if (s.height !== undefined) return s.height;
  return Object.hasOwn(DEFAULT_HEIGHTS, s.type) ? DEFAULT_HEIGHTS[s.type] : 0;
}
