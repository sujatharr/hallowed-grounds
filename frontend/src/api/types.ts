// Mirrors the Backend wire types. Keep in sync by hand with:
//   - src/types.ts (repo root): Design (incl. hasPets, trees, areas, windows), DesignSummary, Bed, Structure, PlantPlacement, Tree, Area, Window, StructureType, GroundType, LouvreState, PathMaterial, BedEdging, TreeKind, Facing
//   - backend/src/agent/types.ts: ToolCallRecord, and createdDraftId (AgentLoopResult; added to the chat response in backend/src/routes/chat.ts)
//   - src/checkDesign.ts and src/plants/types.ts: CheckResult, BedCheck (incl. open-sky fields: openSkySummerHours, openSkyWinterHours, enclosureType, transmission), Warning (incl. detail), WarningKind (incl. pet_unlisted), plants entry (incl. category: Category and form: Form from src/plants/types.ts)
//   - src/sun/location.ts: Location
//   - src/types.ts (DesignSummary.draftOf, Design.draftOf) and src/sunMap.ts / backend/src/agent/types.ts: SunMap, SunMapCell, AreaSunSummary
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
  | 'glasshouse'
  | 'pool'
  | 'pool_fence'
  | 'garage'
  | 'deck'
  | 'gazebo'
  | 'louvred_roof'
  | 'lawn';

export type EnclosureType = 'netted_enclosure' | 'shade_house' | 'glasshouse';
export type GroundType = 'lawn';
export type LouvreState = 'open' | 'closed';
export type PathMaterial = 'pavers' | 'gravel' | 'stepping_stones' | 'concrete';
export type BedEdging = 'none' | 'steel' | 'brick' | 'timber' | 'stone';
export type TreeKind = 'palm' | 'broadleaf' | 'conifer';
export type Facing =
  | 'north' | 'north_east' | 'east' | 'south_east' | 'south' | 'south_west' | 'west' | 'north_west';

export interface Bed {
  id: string;
  name: string;
  polygon: Point[];
  surface: Surface;
  enclosureId?: string;
  edging?: BedEdging;
  keep?: boolean;
}

export interface Structure {
  id: string;
  name: string;
  type: StructureType;
  polygon: Point[];
  height?: number; // metres, 0..30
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
  /** Id of the Design this Draft was copied from. Present only for Drafts. */
  draftOf?: string;
}

export interface DesignSummary {
  id: string;
  name: string;
  postcode: string;
  /** Id of the original Design. Present only for Drafts. */
  draftOf?: string;
}

export type Season = 'winter' | 'summer';

export interface SunMapCell {
  x: number;
  y: number;
  hours: number;
}

export interface AreaSunSummary {
  area: string;
  min: number;
  mean: number;
  max: number;
  sunniestCell: SunMapCell;
  shadiestCell: SunMapCell;
}

export interface SunMap {
  cellSize: number;
  cells: SunMapCell[];
  areas: AreaSunSummary[];
}

export interface ToolCallRecord {
  name: string;
  arguments: Record<string, unknown>;
  status: 'ok' | 'error';
  /** First line of the tool's error text (at most 200 characters). Only on failed steps. */
  reason?: string;
}

export interface ChatResponse {
  reply: string;
  toolCalls: ToolCallRecord[];
  design: Design | null;
  /** Id from the last successful create_draft in the request; absent otherwise. */
  createdDraftId?: string;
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

// Source: src/checkDesign.ts (SceneSunEntry)
export interface SceneSunEntry {
  altitudeDeg: number;
  pageAngleDeg: number;
  sunUp: boolean;
}

// Source: src/checkDesign.ts (CheckResult: structureHeights, sceneSun, windowViews, plants matureSpread/matureHeight)
export interface CheckResult {
  beds: BedCheck[];
  warnings: Warning[];
  unknownPlantIds: string[];
  /** category is optional so an older backend build or a cached response is still valid. */
  plants: Record<
    string,
    {
      commonName: string;
      botanicalName: string;
      category?: Category;
      form?: Form;
      matureSpread?: number;
      matureHeight?: number;
    }
  >;
  location: Location;
  /** Structure id -> resolved height in metres. */
  structureHeights?: Record<string, number>;
  /** Sun at the highest-altitude sample of each season's date. */
  sceneSun?: { summer: SceneSunEntry; winter: SceneSunEntry };
  /** Window id -> page angle (degrees clockwise from the top of the page) of its facing. */
  windowViews?: Record<string, number>;
  /** Optional so an older backend build or a cached response is still valid. */
  winterShadows?: StructureShadow[];
}

// Source: backend/src/protection/config.ts and backend/src/routes/demoInfo.ts (GET /api/demo-info)
export interface DemoInfo {
  demoSeed: boolean;
  draftMaxAgeHours: number;
}
