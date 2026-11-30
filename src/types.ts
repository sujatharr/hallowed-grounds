export type Point = [number, number]; // metres
export type Surface = 'mulch' | 'gravel'; // areas of the lot without a bed are lawn
export type ObstacleType =
  | 'house' | 'shed' | 'fence' | 'water_tank' | 'compost_bin' | 'patio' | 'path' | 'seating';
export type EnclosureType = 'netted_enclosure' | 'shade_house' | 'glasshouse';
export type GroundType = 'lawn';
/** The seven types added by landscape-elements. Their placement rules arrive in later tasks. */
export type NewStructureType =
  | 'pool' | 'pool_fence' | 'garage' | 'deck' | 'gazebo' | 'louvred_roof' | GroundType;
export type StructureType = ObstacleType | EnclosureType | NewStructureType;

export type LouvreState = 'open' | 'closed';
export type PathMaterial = 'pavers' | 'gravel' | 'stepping_stones' | 'concrete';
export type BedEdging = 'none' | 'steel' | 'brick' | 'timber' | 'stone';
export type TreeKind = 'palm' | 'broadleaf' | 'conifer';
export type Facing =
  | 'north' | 'north_east' | 'east' | 'south_east' | 'south' | 'south_west' | 'west' | 'north_west';

/** The eight pre-existing obstacle types. New types are listed in NEW_STRUCTURE_TYPES. */
export const OBSTACLE_TYPES: readonly ObstacleType[] = [
  'house', 'shed', 'fence', 'water_tank', 'compost_bin', 'patio', 'path', 'seating',
];
export const NEW_STRUCTURE_TYPES: readonly NewStructureType[] = [
  'pool', 'pool_fence', 'garage', 'deck', 'gazebo', 'louvred_roof', 'lawn',
];
export const GROUND_TYPES: readonly GroundType[] = ['lawn'];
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
export function castsShade(structure: Pick<Structure, 'type' | 'louvreState'>): boolean {
  switch (structure.type) {
    case 'louvred_roof':
      return structure.louvreState === 'closed'; // open or absent: no shade
    case 'pool':
    case 'pool_fence':
    case 'deck':
    case 'lawn':
      return false;
    default:
      return !isEnclosureType(structure.type);
  }
}

export interface Bed {
  id: string;
  name: string;
  polygon: Point[];
  surface: Surface;
  enclosureId?: string; // derived; see withDerivedEnclosureIds
  edging?: BedEdging;
  keep?: boolean;
}

export interface Structure {
  id: string;
  name: string;
  type: StructureType;
  polygon: Point[];
  height?: number; // metres, 0..30; optional so legacy files load unchanged
  material?: PathMaterial;
  gate?: Point;
  louvreState?: LouvreState;
  keep?: boolean;
}

export interface PlantPlacement {
  id: string;
  plantId: string;
  bedId: string;
  position: Point;
  spread: number; // 0.01..150
  keep?: boolean;
}

export interface Tree {
  id: string;
  name: string;
  position: Point;
  height: number;
  spread: number;
  kind: TreeKind;
  castsShade: true;
  keep?: boolean;
}

export interface Area {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  depth: number;
}

export interface Window {
  id: string;
  name: string;
  structureId: string;
  position: Point;
  facing: Facing;
}

export interface StyleChoice {
  area?: string;
  styleId: string;
}

export interface Brief {
  styles?: StyleChoice[];
  uses?: string[];
  maintenance: 'low' | 'medium' | 'high';
  fragrance?: boolean;
  wishes?: string; // at most 500 characters
  keepNotes?: string; // at most 500 characters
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
  trees?: Tree[];
  areas?: Area[];
  windows?: Window[];
  brief?: Brief;
  draftOf?: string; // id of the Design this Draft was copied from
}

export interface DesignSummary {
  id: string;
  name: string;
  postcode: string;
  draftOf?: string; // present only for Drafts
}
