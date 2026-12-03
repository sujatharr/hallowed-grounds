// Plain data model for the 3D scene. No functions, classes, React or Three.js types.
import type { Warning } from '../api/types';
import type { Effect } from '../plants/warningToEffect';
import type { PlantPart } from './plantParts';

export type SceneObjectKind = 'ground' | 'bed' | 'structure' | 'plant' | 'tree' | 'window' | 'effect';

export type SceneShape =
  | 'polygon_flat' // ground, lawn, pool water, flat patio/path, deck top
  | 'polygon_extrusion' // beds, most structures
  | 'railing' // pool_fence
  | 'roof_slab' // louvred_roof, gazebo
  | 'canopy_on_trunk' // plant canopy / flowering / tree broadleaf
  | 'mound' // plant herb
  | 'blade_fan' // plant strappy
  | 'disc' // plant groundcover
  | 'frond_set' // plant fern, palm crown
  | 'cone_layers' // conifer
  | 'panel' // window
  | 'skull'
  | 'bang'
  | 'eyes'; // effect glyphs

export interface SceneObject {
  /** Bed/structure/plant/tree/window: the source Item's id. Ground: 'ground'. Effect: `${placementId}:${effect}`. */
  id: string;
  kind: SceneObjectKind;
  shape: SceneShape;
  /** Scene-space position (already through planToScene / heightToSceneY). */
  position: { x: number; y: number; z: number };
  /** Footprint polygon in scene x/z, for polygon-based shapes; undefined otherwise. */
  footprint?: Array<{ x: number; z: number }>;
  dimensions: { width?: number; depth?: number; height?: number; diameter?: number };
  /** Resolved CSS colour string, always taken from the ColourMap. */
  colour: string;
  /** House and garage only: the colour of the roof (the top face), when the theme defines one. The walls use `colour`. */
  roofColour?: string;
  /** 0..1; undefined means fully opaque. */
  opacity?: number;
  wireframe?: boolean;
  /** Bed polygon with fewer than 3 points. */
  zeroArea?: boolean;
  /** Window whose house is missing. */
  unattached?: boolean;
  material?: 'grass' | 'mulch' | 'paving' | 'roofHatch' | 'water' | 'timber' | 'none';
  edging?: { colour: string; riseM: number } | undefined;
  /** louvred_roof / gazebo: true draws solid slats, false draws an outline only. */
  solid?: boolean;
  /** window: page angle the window faces, from checkResult.windowViews (absent when the server gave none). */
  facingPageAngleDeg?: number;
  /** pool_fence: the gate point in scene x/z. */
  gate?: { x: number; z: number };
  /** structure: the structure type in plain words, for example "louvred roof". */
  structureType?: string;
  /** tree: palm, broadleaf or conifer. */
  treeKind?: string;
  /** window: the facing in plain words, for example "north east". */
  facingWords?: string;
  /** plant: each Warning message of the placement, plus the detail text of a pet_unlisted Warning. */
  warningNotes?: string[];
  castsShadow: boolean;
  receivesShadow: boolean;
  keep?: boolean;
  /** From warningToEffect; empty for non-plant kinds. */
  effects: Effect[];
  /** Plant only. */
  fill?: 'brown' | 'ghost' | 'normal';
  /** Plant only, set with 'brown' fill. */
  drooping?: boolean;
  /** Plant only: the simple parts the plant is drawn from. The Three_Layer draws these when present. */
  parts?: PlantPart[];
  /** placementId / structure id / tree id / window id this object was built from. */
  sourceId: string;
  label: {
    name: string;
    extra?: string[];
  };
}

export interface SceneSunDescription {
  /** False when checkResult.sceneSun is missing. */
  available: boolean;
  sunUp: boolean;
  /** Direction unit vector in scene space, derived from pageAngleDeg. */
  direction?: { x: number; y: number; z: number };
  altitudeDeg?: number;
}

/** Lot bounding box in plan metres, used by the camera presets. */
export interface LotBoundingBox {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** A name that floats above a bed, structure or Area. The Three_Layer shows it only when it fits the footprint. */
export interface SceneLabel {
  /** `${kind}:${sourceId}`. */
  id: string;
  kind: 'bed' | 'structure' | 'area';
  text: string;
  /** Scene position above the object. */
  anchor: { x: number; y: number; z: number };
  /** The object's footprint in scene x/z. Its width on screen decides whether the label fits. */
  footprint: Array<{ x: number; z: number }>;
}

/** A skull icon that floats above a pet-toxic plant. It is made only when Pets is on. */
export interface SceneSkull {
  /** `skull:${placementId}`. */
  id: string;
  /** Scene position of the icon's bottom centre, above the plant. */
  anchor: { x: number; y: number; z: number };
}

export interface SceneSpec {
  objects: SceneObject[];
  /** One label per bed, structure and Area. Absent in a spec built by older code. */
  labels?: SceneLabel[];
  /** One skull per pet-toxic plant when Pets is on. Absent or empty otherwise. */
  skulls?: SceneSkull[];
  sun: SceneSunDescription;
  /** Derived from the lot size. */
  fog: { near: number; far: number };
  lotBoundingBox: LotBoundingBox;
  northPageAngleDeg: number;
  /** Carried through unchanged, for the scene summary. */
  warnings: Warning[];
}

/**
 * Theme colours read from the Theme_File, keyed by token name (for example a bed
 * or structure type). The Scene_Builder takes every colour from this map.
 */
export type ColourMap = Readonly<Record<string, string>>;
