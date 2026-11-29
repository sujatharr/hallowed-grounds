// Mirrors the Backend wire types. Keep in sync by hand with:
//   - src/types.ts (repo root): Design (incl. hasPets), DesignSummary, Bed, Structure, PlantPlacement
//   - backend/src/agent/types.ts: ToolCallRecord
//   - src/checkDesign.ts and src/plants/types.ts: CheckResult, BedCheck (incl. open-sky fields: openSkySummerHours, openSkyWinterHours, enclosureType, transmission), Warning (incl. detail), WarningKind (incl. pet_unlisted), plants entry (incl. category: Category and form: Form from src/plants/types.ts)
//   - src/sun/location.ts: Location
// Do not import from those files.

export type Point = [number, number]; // metres
export type Category =
  | 'herb'
  | 'vegetable'
  | 'fruit'
  | 'flowering'
  | 'native'
  | 'shrub'
  | 'groundcover'
  | 'shade';
export type Form = 'canopy' | 'flowering' | 'herb' | 'strappy' | 'groundcover' | 'fern';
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

export type EnclosureType = 'netted_enclosure' | 'shade_house' | 'glasshouse';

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
  /** Open-sky fields: present together only for a bed inside a resolved enclosure. */
  openSkySummerHours?: number;
  openSkyWinterHours?: number;
  enclosureType?: EnclosureType;
  /** Fraction of light the enclosure lets through, 0..1. */
  transmission?: number;
}

/** The only definition of the Warning_Kind list in the frontend. */
export const WARNING_KINDS = ['scorch', 'sulk', 'crowding', 'pet_toxic', 'pet_unlisted', 'possum'] as const;
export type WarningKind = (typeof WARNING_KINDS)[number];

export interface Warning {
  plantId: string;
  kind: WarningKind;
  message: string;
  detail?: string;
  placementId: string;
  bedId: string;
}

// Source: src/checkDesign.ts (CheckResult.winterShadows) and src/sun/winterShadows.ts (StructureShadow)
export interface StructureShadow {
  structureId: string;
  polygon: Point[];
}

export interface CheckResult {
  beds: BedCheck[];
  warnings: Warning[];
  unknownPlantIds: string[];
  /** category is optional so an older backend build or a cached response is still valid. */
  plants: Record<string, { commonName: string; botanicalName: string; category?: Category; form?: Form }>;
  location: Location;
  /** Optional so an older backend build or a cached response is still valid. */
  winterShadows?: StructureShadow[];
}
