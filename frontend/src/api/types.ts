// Mirrors the Backend wire types. Keep in sync by hand with:
//   - src/types.ts (repo root): Design (incl. hasPets), DesignSummary, Bed, Structure, PlantPlacement
//   - backend/src/agent/types.ts: ToolCallRecord
//   - src/checkDesign.ts and src/plants/types.ts: CheckResult, BedCheck, Warning (incl. detail), WarningKind (incl. pet_unlisted)
//   - src/sun/location.ts: Location
// Do not import from those files.

export type Point = [number, number]; // metres
export type Surface = 'mulch' | 'gravel'; // areas of the lot without a bed are lawn
export type StructureType =
  | 'house'
  | 'shed'
  | 'fence'
  | 'water_tank'
  | 'compost_bin'
  | 'patio'
  | 'path'
  | 'seating'
  | 'netted_enclosure'
  | 'shade_house'
  | 'glasshouse';

export interface Bed {
  id: string;
  name: string;
  polygon: Point[];
  surface: Surface;
  enclosureId?: string;
}

export interface Structure {
  id: string;
  name: string;
  type: StructureType;
  polygon: Point[];
  height?: number; // metres, 0..30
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

export interface ToolCallRecord {
  name: string;
  arguments: Record<string, unknown>;
  status: 'ok' | 'error';
}

export interface ChatResponse {
  reply: string;
  toolCalls: ToolCallRecord[];
  design: Design | null;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface Location {
  lat: number;
  lon: number;
  /** True when the postcode was not recognised and Brisbane was used instead. */
  fallback: boolean;
}

export interface BedCheck {
  id: string;
  name: string;
  summerHours: number;
  winterHours: number;
  enclosureId?: string;
}

export type WarningKind = 'scorch' | 'sulk' | 'crowding' | 'pet_toxic' | 'pet_unlisted' | 'possum';

export interface Warning {
  plantId: string;
  kind: WarningKind;
  message: string;
  detail?: string;
  placementId: string;
  bedId: string;
}

export interface CheckResult {
  beds: BedCheck[];
  warnings: Warning[];
  unknownPlantIds: string[];
  plants: Record<string, { commonName: string; botanicalName: string }>;
  location: Location;
}
