export type Point = [number, number]; // metres
export type Surface = 'mulch' | 'gravel'; // areas of the lot without a bed are lawn
export type StructureType = 'house' | 'shed' | 'fence';

export interface Bed {
  id: string;
  name: string;
  polygon: Point[];
  surface: Surface;
}

export interface Structure {
  id: string;
  name: string;
  type: StructureType;
  polygon: Point[];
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
}

export interface DesignSummary {
  id: string;
  name: string;
  postcode: string;
}
