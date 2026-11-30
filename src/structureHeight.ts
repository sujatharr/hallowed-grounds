import type { StructureType } from './types.js';

export const MIN_STRUCTURE_HEIGHT = 0;
export const MAX_STRUCTURE_HEIGHT = 30;

export const DEFAULT_HEIGHTS: Readonly<Record<StructureType, number>> = {
  house: 5, shed: 2.5, fence: 1.8, glasshouse: 2.5, shade_house: 2.5,
  netted_enclosure: 2, water_tank: 2, compost_bin: 1, seating: 0.5, patio: 0, path: 0,
  pool: 0, pool_fence: 1.2, garage: 3, deck: 0.3, gazebo: 2.7, louvred_roof: 2.7, lawn: 0,
};

export function defaultHeightFor(type: StructureType): number {
  return DEFAULT_HEIGHTS[type];
}

/** Stored height, else the default for the type, else 0 for an unknown type. */
export function resolveHeight(s: { type: string; height?: number }): number {
  return s.height ?? (DEFAULT_HEIGHTS as Record<string, number | undefined>)[s.type] ?? 0;
}
