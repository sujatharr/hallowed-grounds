export type Point = [number, number]; // metres
export type Surface = 'mulch' | 'gravel'; // areas of the lot without a bed are lawn
export type ObstacleType =
  | 'house' | 'shed' | 'fence' | 'water_tank' | 'compost_bin' | 'patio' | 'path' | 'seating';
export type EnclosureType = 'netted_enclosure' | 'shade_house' | 'glasshouse';
export type StructureType = ObstacleType | EnclosureType;

export const OBSTACLE_TYPES: readonly ObstacleType[] = [
  'house', 'shed', 'fence', 'water_tank', 'compost_bin', 'patio', 'path', 'seating',
];
export const ENCLOSURE_TYPES: readonly EnclosureType[] = [
  'netted_enclosure', 'shade_house', 'glasshouse',
];

export function isEnclosureType(t: StructureType): t is EnclosureType {
  return (ENCLOSURE_TYPES as readonly string[]).includes(t);
}

/**
 * True when a structure of this type casts a shadow. Enclosures only filter
 * light (see `TRANSMISSION`), so they do not cast shade. The 3D view must use
 * this predicate so it agrees with the sun simulation.
 */
export function castsShade(t: StructureType): boolean {
  return !isEnclosureType(t);
}

export interface Bed {
  id: string;
  name: string;
  polygon: Point[];
  surface: Surface;
  enclosureId?: string; // derived; see withDerivedEnclosureIds
}

export interface Structure {
  id: string;
  name: string;
  type: StructureType;
  polygon: Point[];
  height?: number; // metres, 0..30; optional so legacy files load unchanged
}

export interface PlantPlacement {
  id: string;
  plantId: string;
  bedId: string;
  position: Point;
  spread: number; // 0.01..150
}

export interface Design {
  id: string;
  name: string;
  postcode: string;
  northAngle: number; // 0..359
  lotBoundary: Point[];
  structures: Structure[];
  beds: Bed[];
  plantPlacements: PlantPlacement[];
  hasPets?: boolean;
}

export interface DesignSummary {
  id: string;
  name: string;
  postcode: string;
}
