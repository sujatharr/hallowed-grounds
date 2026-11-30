import type { AlongInput, AlongPosition, AlongSide } from './alongBed.js';
import { isValidDesignId } from './ids.js';
import { MAX_STRUCTURE_HEIGHT, MIN_STRUCTURE_HEIGHT } from './structureHeight.js';
import { ENCLOSURE_TYPES, NEW_STRUCTURE_TYPES, OBSTACLE_TYPES } from './types.js';
import type {
  BedEdging,
  Facing,
  LouvreState,
  PathMaterial,
  Point,
  StructureType,
  Surface,
  TreeKind,
} from './types.js';
import type { Tag } from './plants/types.js';
import { TAGS } from './plants/validatePlant.js';

export interface ValidationError {
  field: string;
  message: string;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: ValidationError };

const POSTCODE_PATTERN = /^[0-9]{4}$/;
const SURFACES: readonly Surface[] = ['mulch', 'gravel'];
const MAX_LOT_POINTS = 10_000;
const MAX_BED_POINTS = 1000;
const MAX_BED_NAME = 100;
export const MAX_STRUCTURE_NAME = 100;
export const MAX_STRUCTURE_POINTS = 1000;
const STRUCTURE_TYPES: readonly StructureType[] = [
  ...OBSTACLE_TYPES,
  ...ENCLOSURE_TYPES,
  ...NEW_STRUCTURE_TYPES,
];

function fail(field: string, message: string): { ok: false; error: ValidationError } {
  return { ok: false, error: { field, message } };
}

function asRecord(args: unknown): Record<string, unknown> {
  return typeof args === 'object' && args !== null && !Array.isArray(args)
    ? (args as Record<string, unknown>)
    : {};
}

function checkDesignId(args: Record<string, unknown>): ValidationError | undefined {
  if (!isValidDesignId(args.design_id)) {
    return { field: 'design_id', message: 'Invalid design_id: must be a lowercase UUID v4' };
  }
  return undefined;
}

function checkPostcode(value: unknown): ValidationError | undefined {
  if (typeof value !== 'string' || !POSTCODE_PATTERN.test(value)) {
    return { field: 'postcode', message: 'Invalid postcode: must be exactly 4 digits (0-9)' };
  }
  return undefined;
}

function checkPoints(
  field: string,
  value: unknown,
  min: number,
  max: number,
): ValidationResult<Point[]> {
  if (!Array.isArray(value) || value.length < min || value.length > max) {
    return fail(field, `Invalid ${field}: must be an array of ${min} to ${max} points`);
  }
  const points: Point[] = [];
  for (let i = 0; i < value.length; i++) {
    const p: unknown = value[i];
    if (
      !Array.isArray(p) ||
      p.length !== 2 ||
      typeof p[0] !== 'number' ||
      typeof p[1] !== 'number' ||
      !Number.isFinite(p[0]) ||
      !Number.isFinite(p[1])
    ) {
      return fail(
        field,
        `Invalid ${field}[${i}]: must be a pair of finite numbers [x, y]`,
      );
    }
    points.push([p[0], p[1]]);
  }
  return { ok: true, value: points };
}

export function validateGetDesign(args: unknown): ValidationResult<{ designId: string }> {
  const a = asRecord(args);
  const err = checkDesignId(a);
  if (err) return { ok: false, error: err };
  return { ok: true, value: { designId: a.design_id as string } };
}

export function validateCreateDraft(
  args: unknown,
): ValidationResult<{ designId: string; name: string }> {
  const a = asRecord(args);
  const err = checkDesignId(a);
  if (err) return { ok: false, error: err };
  if (typeof a.name !== 'string' || a.name.trim().length === 0 || a.name.length > MAX_BED_NAME) {
    return fail('name', `Invalid name: must be a non-empty string of at most ${MAX_BED_NAME} characters`);
  }
  return { ok: true, value: { designId: a.design_id as string, name: a.name } };
}

export function validateCreateDesign(
  args: unknown,
): ValidationResult<{
  name: string;
  postcode: string;
  lotBoundary: Point[];
  northAngle: number;
  hasPets?: boolean;
}> {
  // Any client-supplied `id` / `design_id` is ignored.
  const a = asRecord(args);
  if (typeof a.name !== 'string' || a.name.length === 0) {
    return fail('name', 'Invalid name: must be a non-empty string');
  }
  const pcErr = checkPostcode(a.postcode);
  if (pcErr) return { ok: false, error: pcErr };
  const lot = checkPoints('lot_boundary', a.lot_boundary, 3, MAX_LOT_POINTS);
  if (!lot.ok) return lot;
  let northAngle = 0;
  if (a.northAngle !== undefined) {
    if (
      typeof a.northAngle !== 'number' ||
      !Number.isFinite(a.northAngle) ||
      a.northAngle < 0 ||
      a.northAngle > 359
    ) {
      return fail('northAngle', 'Invalid northAngle: must be a number from 0 to 359');
    }
    northAngle = a.northAngle;
  }
  if (a.has_pets !== undefined && typeof a.has_pets !== 'boolean') {
    return fail('has_pets', 'Invalid has_pets: must be a boolean');
  }
  const value: {
    name: string;
    postcode: string;
    lotBoundary: Point[];
    northAngle: number;
    hasPets?: boolean;
  } = { name: a.name, postcode: a.postcode as string, lotBoundary: lot.value, northAngle };
  if (a.has_pets !== undefined) value.hasPets = a.has_pets;
  return { ok: true, value };
}

export function validateSetPets(
  args: unknown,
): ValidationResult<{ designId: string; hasPets: boolean }> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  if (typeof a.has_pets !== 'boolean') {
    return fail('has_pets', 'Invalid has_pets: must be a boolean');
  }
  return { ok: true, value: { designId: a.design_id as string, hasPets: a.has_pets } };
}

/** Checks only design_id; the brief itself is validated by setBrief, which needs the design. */
export function validateSetBrief(args: unknown): ValidationResult<{ designId: string; brief: unknown }> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  return { ok: true, value: { designId: a.design_id as string, brief: a.brief } };
}

const ALONG_SIDES: readonly AlongSide[] = ['north', 'south', 'east', 'west'];
const ALONG_POSITIONS: readonly AlongPosition[] = ['centre', 'start', 'end'];
const MAX_ALONG_SIZE = 1000;

export type AddBedValue =
  | { designId: string; name: string; polygon: Point[]; surface: Surface }
  | { designId: string; name: string; along: AlongInput; surface: Surface };

function checkAlongSize(field: 'width' | 'depth', value: unknown): ValidationError | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > MAX_ALONG_SIZE) {
    return {
      field,
      message: `Invalid ${field}: must be a finite number of metres greater than 0 and at most ${MAX_ALONG_SIZE}`,
    };
  }
  return undefined;
}

export function validateAddBed(args: unknown): ValidationResult<AddBedValue> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  if (typeof a.name !== 'string' || a.name.length < 1 || a.name.length > MAX_BED_NAME) {
    return fail('name', `Invalid name: must be a string of 1 to ${MAX_BED_NAME} characters`);
  }
  if (a.along !== undefined) {
    if (a.polygon !== undefined) {
      return fail('along', 'Invalid along: provide either polygon or along, not both');
    }
    if (typeof a.along !== 'string' || !ALONG_SIDES.includes(a.along as AlongSide)) {
      return fail('along', `Invalid along: must be one of ${ALONG_SIDES.join(', ')}`);
    }
    const wErr = checkAlongSize('width', a.width);
    if (wErr) return { ok: false, error: wErr };
    const dErr = checkAlongSize('depth', a.depth);
    if (dErr) return { ok: false, error: dErr };
    if (
      a.position !== undefined &&
      (typeof a.position !== 'string' || !ALONG_POSITIONS.includes(a.position as AlongPosition))
    ) {
      return fail('position', `Invalid position: must be one of ${ALONG_POSITIONS.join(', ')}`);
    }
    if (typeof a.surface !== 'string' || !SURFACES.includes(a.surface as Surface)) {
      return fail('surface', `Invalid surface: must be one of ${SURFACES.join(', ')}`);
    }
    const along: AlongInput = {
      width: a.width as number,
      depth: a.depth as number,
      along: a.along as AlongSide,
    };
    if (a.position !== undefined) along.position = a.position as AlongPosition;
    return {
      ok: true,
      value: { designId: a.design_id as string, name: a.name, along, surface: a.surface as Surface },
    };
  }
  const poly = checkPoints('polygon', a.polygon, 3, MAX_BED_POINTS);
  if (!poly.ok) return poly;
  if (typeof a.surface !== 'string' || !SURFACES.includes(a.surface as Surface)) {
    return fail('surface', `Invalid surface: must be one of ${SURFACES.join(', ')}`);
  }
  return {
    ok: true,
    value: {
      designId: a.design_id as string,
      name: a.name,
      polygon: poly.value,
      surface: a.surface as Surface,
    },
  };
}

function checkHeight(value: unknown): ValidationError | undefined {
  if (value === undefined) return undefined;
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < MIN_STRUCTURE_HEIGHT ||
    value > MAX_STRUCTURE_HEIGHT
  ) {
    return {
      field: 'height',
      message: `Invalid height: must be a number of metres from ${MIN_STRUCTURE_HEIGHT} to ${MAX_STRUCTURE_HEIGHT}`,
    };
  }
  return undefined;
}

const PATH_MATERIALS: readonly PathMaterial[] = ['pavers', 'gravel', 'stepping_stones', 'concrete'];
const LOUVRE_STATES: readonly LouvreState[] = ['open', 'closed'];
const BED_EDGINGS: readonly BedEdging[] = ['none', 'steel', 'brick', 'timber', 'stone'];
const TREE_KINDS: readonly TreeKind[] = ['palm', 'broadleaf', 'conifer'];
const FACINGS: readonly Facing[] = [
  'north',
  'north_east',
  'east',
  'south_east',
  'south',
  'south_west',
  'west',
  'north_west',
];
const MIN_TREE_HEIGHT = 0.5;
const MAX_TREE_HEIGHT = 40;
const MIN_TREE_SPREAD = 0.5;
const MAX_TREE_SPREAD = 30;
const MAX_AREA_NAME = 50;
const MAX_TREE_NAME = 100;
const MAX_WINDOW_NAME = 100;

function checkPoint(field: string, value: unknown): ValidationError | undefined {
  if (
    !Array.isArray(value) ||
    value.length !== 2 ||
    typeof value[0] !== 'number' ||
    typeof value[1] !== 'number' ||
    !Number.isFinite(value[0]) ||
    !Number.isFinite(value[1])
  ) {
    return { field, message: `Invalid ${field}: must be a pair of finite numbers [x, y]` };
  }
  return undefined;
}

function checkOptionalKeep(value: unknown): ValidationError | undefined {
  if (value !== undefined && typeof value !== 'boolean') {
    return { field: 'keep', message: 'Invalid keep: must be a boolean' };
  }
  return undefined;
}

function checkEnum(
  field: string,
  value: unknown,
  accepted: readonly string[],
): ValidationError | undefined {
  if (typeof value !== 'string' || !accepted.includes(value)) {
    return { field, message: `Invalid ${field}: must be one of ${accepted.join(', ')}` };
  }
  return undefined;
}

function checkNumberRange(
  field: string,
  value: unknown,
  min: number,
  max: number,
): ValidationError | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    return {
      field,
      message: `Invalid ${field}: must be a number of metres from ${min} to ${max}`,
    };
  }
  return undefined;
}

function checkName(field: string, value: unknown, max: number): ValidationError | undefined {
  if (typeof value !== 'string' || value.length < 1 || value.length > max) {
    return { field, message: `Invalid ${field}: must be a string of 1 to ${max} characters` };
  }
  return undefined;
}

function checkFinite(field: string, value: unknown): ValidationError | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return { field, message: `Invalid ${field}: must be a finite number of metres` };
  }
  return undefined;
}

function checkPositive(field: string, value: unknown): ValidationError | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return { field, message: `Invalid ${field}: must be a finite number of metres greater than 0` };
  }
  return undefined;
}

function checkNonBlank(field: string, value: unknown): ValidationError | undefined {
  if (typeof value !== 'string' || value.trim().length === 0) {
    return { field, message: `Invalid ${field}: must be a non-blank string` };
  }
  return undefined;
}

export function validateAddStructure(
  args: unknown,
): ValidationResult<{
  designId: string;
  name: string;
  type: StructureType;
  polygon: Point[];
  height?: number;
  material?: PathMaterial;
  gate?: Point;
  keep?: boolean;
}> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  if (
    typeof a.name !== 'string' ||
    a.name.length < 1 ||
    a.name.length > MAX_STRUCTURE_NAME
  ) {
    return fail('name', `Invalid name: must be a string of 1 to ${MAX_STRUCTURE_NAME} characters`);
  }
  if (typeof a.type !== 'string' || !STRUCTURE_TYPES.includes(a.type as StructureType)) {
    return fail('type', `Invalid type: must be one of ${STRUCTURE_TYPES.join(', ')}`);
  }
  const poly = checkPoints('polygon', a.polygon, 3, MAX_STRUCTURE_POINTS);
  if (!poly.ok) return poly;
  const heightErr = checkHeight(a.height);
  if (heightErr) return { ok: false, error: heightErr };
  if (a.material !== undefined) {
    if (a.type !== 'path') {
      return fail('material', 'Invalid material: only path structures take a material');
    }
    const matErr = checkEnum('material', a.material, PATH_MATERIALS);
    if (matErr) return { ok: false, error: matErr };
  }
  if (a.gate !== undefined) {
    if (a.type !== 'pool_fence') {
      return fail('gate', 'Invalid gate: only pool_fence structures take a gate');
    }
    const gateErr = checkPoint('gate', a.gate);
    if (gateErr) return { ok: false, error: gateErr };
  }
  const keepErr = checkOptionalKeep(a.keep);
  if (keepErr) return { ok: false, error: keepErr };
  const value: {
    designId: string;
    name: string;
    type: StructureType;
    polygon: Point[];
    height?: number;
    material?: PathMaterial;
    gate?: Point;
    keep?: boolean;
  } = {
    designId: a.design_id as string,
    name: a.name,
    type: a.type as StructureType,
    polygon: poly.value,
  };
  if (a.height !== undefined) value.height = a.height as number;
  if (a.material !== undefined) value.material = a.material as PathMaterial;
  if (a.gate !== undefined) {
    const g = a.gate as number[];
    value.gate = [g[0] as number, g[1] as number];
  }
  if (a.keep !== undefined) value.keep = a.keep as boolean;
  return { ok: true, value };
}

export function validateSetLouvres(
  args: unknown,
): ValidationResult<{ designId: string; structureId: string; state: LouvreState }> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  const sErr = checkNonBlank('structure_id', a.structure_id);
  if (sErr) return { ok: false, error: sErr };
  const stErr = checkEnum('state', a.state, LOUVRE_STATES);
  if (stErr) return { ok: false, error: stErr };
  return {
    ok: true,
    value: {
      designId: a.design_id as string,
      structureId: a.structure_id as string,
      state: a.state as LouvreState,
    },
  };
}

export function validateSetBedEdging(
  args: unknown,
): ValidationResult<{ designId: string; bedId: string; edging: BedEdging }> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  const bErr = checkNonBlank('bed_id', a.bed_id);
  if (bErr) return { ok: false, error: bErr };
  const eErr = checkEnum('edging', a.edging, BED_EDGINGS);
  if (eErr) return { ok: false, error: eErr };
  return {
    ok: true,
    value: {
      designId: a.design_id as string,
      bedId: a.bed_id as string,
      edging: a.edging as BedEdging,
    },
  };
}

export function validateSetKeep(
  args: unknown,
): ValidationResult<{ designId: string; itemId: string; keep: boolean }> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  const iErr = checkNonBlank('item_id', a.item_id);
  if (iErr) return { ok: false, error: iErr };
  if (typeof a.keep !== 'boolean') return fail('keep', 'Invalid keep: must be a boolean');
  return {
    ok: true,
    value: { designId: a.design_id as string, itemId: a.item_id as string, keep: a.keep },
  };
}

export function validateAddTree(args: unknown): ValidationResult<{
  designId: string;
  name: string;
  position: Point;
  height: number;
  spread: number;
  kind: TreeKind;
  keep?: boolean;
}> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  const nErr = checkName('name', a.name, MAX_TREE_NAME);
  if (nErr) return { ok: false, error: nErr };
  const pErr = checkPoint('position', a.position);
  if (pErr) return { ok: false, error: pErr };
  const hErr = checkNumberRange('height', a.height, MIN_TREE_HEIGHT, MAX_TREE_HEIGHT);
  if (hErr) return { ok: false, error: hErr };
  const sErr = checkNumberRange('spread', a.spread, MIN_TREE_SPREAD, MAX_TREE_SPREAD);
  if (sErr) return { ok: false, error: sErr };
  const kErr = checkEnum('kind', a.kind, TREE_KINDS);
  if (kErr) return { ok: false, error: kErr };
  const keepErr = checkOptionalKeep(a.keep);
  if (keepErr) return { ok: false, error: keepErr };
  const pos = a.position as number[];
  const value: {
    designId: string;
    name: string;
    position: Point;
    height: number;
    spread: number;
    kind: TreeKind;
    keep?: boolean;
  } = {
    designId: a.design_id as string,
    name: a.name as string,
    position: [pos[0] as number, pos[1] as number],
    height: a.height as number,
    spread: a.spread as number,
    kind: a.kind as TreeKind,
  };
  if (a.keep !== undefined) value.keep = a.keep as boolean;
  return { ok: true, value };
}

export function validateAddArea(args: unknown): ValidationResult<{
  designId: string;
  name: string;
  x: number;
  y: number;
  width: number;
  depth: number;
}> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  const nErr = checkName('name', a.name, MAX_AREA_NAME);
  if (nErr) return { ok: false, error: nErr };
  const xErr = checkFinite('x', a.x);
  if (xErr) return { ok: false, error: xErr };
  const yErr = checkFinite('y', a.y);
  if (yErr) return { ok: false, error: yErr };
  const wErr = checkPositive('width', a.width);
  if (wErr) return { ok: false, error: wErr };
  const dErr = checkPositive('depth', a.depth);
  if (dErr) return { ok: false, error: dErr };
  return {
    ok: true,
    value: {
      designId: a.design_id as string,
      name: a.name as string,
      x: a.x as number,
      y: a.y as number,
      width: a.width as number,
      depth: a.depth as number,
    },
  };
}

export function validateAddWindow(args: unknown): ValidationResult<{
  designId: string;
  name: string;
  structureId: string;
  position: Point;
  facing: Facing;
}> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  const nErr = checkName('name', a.name, MAX_WINDOW_NAME);
  if (nErr) return { ok: false, error: nErr };
  const sErr = checkNonBlank('structure_id', a.structure_id);
  if (sErr) return { ok: false, error: sErr };
  const pErr = checkPoint('position', a.position);
  if (pErr) return { ok: false, error: pErr };
  const fErr = checkEnum('facing', a.facing, FACINGS);
  if (fErr) return { ok: false, error: fErr };
  const pos = a.position as number[];
  return {
    ok: true,
    value: {
      designId: a.design_id as string,
      name: a.name as string,
      structureId: a.structure_id as string,
      position: [pos[0] as number, pos[1] as number],
      facing: a.facing as Facing,
    },
  };
}

export function validateRemoveItem(
  args: unknown,
): ValidationResult<{ designId: string; itemId: string }> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  if (typeof a.item_id !== 'string' || a.item_id.trim().length === 0) {
    return fail('item_id', 'Invalid item_id: must be a non-blank string');
  }
  return { ok: true, value: { designId: a.design_id as string, itemId: a.item_id } };
}

export function validateArrangeBed(
  args: unknown,
): ValidationResult<{ designId: string; bedId: string }> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  if (typeof a.bed_id !== 'string') {
    return fail('bed_id', 'Invalid bed_id: must be a string');
  }
  return { ok: true, value: { designId: a.design_id as string, bedId: a.bed_id } };
}

function checkNonEmptyString(field: string, value: unknown): ValidationError | undefined {
  if (typeof value !== 'string' || value.length === 0) {
    return { field, message: `Invalid ${field}: must be a non-empty string` };
  }
  return undefined;
}

/** [wire input name, result key]. Inputs use snake_case per Requirement 7.1. */
const SUGGEST_BOOLEAN_FILTERS = [
  ['pet_safe', 'petSafe'],
  ['edible', 'edible'],
  ['native', 'native'],
  ['low_water', 'lowWater'],
] as const;

export const MAX_SUGGEST_LIMIT = 50;

export function validateSuggestPlants(args: unknown): ValidationResult<{
  designId: string;
  bedId?: string;
  polygon?: Point[];
  styleId?: string;
  limit?: number;
  petSafe?: boolean;
  edible?: boolean;
  native?: boolean;
  lowWater?: boolean;
  tags?: Tag[];
}> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  const hasBed = a.bed_id !== undefined;
  const hasPolygon = a.polygon !== undefined;
  if (hasBed === hasPolygon) {
    return fail('bed_id', 'Invalid footprint: exactly one of bed_id or polygon is required');
  }
  const value: {
    designId: string;
    bedId?: string;
    polygon?: Point[];
    styleId?: string;
    limit?: number;
    petSafe?: boolean;
    edible?: boolean;
    native?: boolean;
    lowWater?: boolean;
    tags?: Tag[];
  } = { designId: a.design_id as string };
  if (hasBed) {
    const bedErr = checkNonEmptyString('bed_id', a.bed_id);
    if (bedErr) return { ok: false, error: bedErr };
    value.bedId = a.bed_id as string;
  } else {
    const poly = checkPoints('polygon', a.polygon, 3, MAX_BED_POINTS);
    if (!poly.ok) return poly;
    value.polygon = poly.value;
  }
  if (a.style_id !== undefined) {
    const sErr = checkNonEmptyString('style_id', a.style_id);
    if (sErr) return { ok: false, error: sErr };
    value.styleId = a.style_id as string;
  }
  if (a.limit !== undefined) {
    if (
      typeof a.limit !== 'number' ||
      !Number.isInteger(a.limit) ||
      a.limit < 1 ||
      a.limit > MAX_SUGGEST_LIMIT
    ) {
      return fail('limit', `Invalid limit: must be a whole number from 1 to ${MAX_SUGGEST_LIMIT}`);
    }
    value.limit = a.limit;
  }
  for (const [field, key] of SUGGEST_BOOLEAN_FILTERS) {
    const v = a[field];
    if (v === undefined) continue;
    if (typeof v !== 'boolean') return fail(field, `Invalid ${field}: must be a boolean`);
    value[key] = v;
  }
  if (a.tags !== undefined) {
    const accepted = `accepted: ${TAGS.join(', ')}`;
    if (!Array.isArray(a.tags)) {
      return fail('tags', `Invalid tags: must be an array of tags; ${accepted}`);
    }
    for (const t of a.tags) {
      if (typeof t !== 'string' || !TAGS.includes(t as Tag)) {
        return fail('tags', `Invalid tags: contains an invalid tag; ${accepted}`);
      }
    }
    value.tags = [...(a.tags as Tag[])];
  }
  return { ok: true, value };
}

export function validatePlacePlant(
  args: unknown,
): ValidationResult<{ designId: string; bedId: string; plantId: string; position: Point; keep?: boolean }> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  const keepErr = checkOptionalKeep(a.keep);
  if (keepErr) return { ok: false, error: keepErr };
  const bedErr = checkNonEmptyString('bed_id', a.bed_id);
  if (bedErr) return { ok: false, error: bedErr };
  const plantErr = checkNonEmptyString('plant_id', a.plant_id);
  if (plantErr) return { ok: false, error: plantErr };
  const pos: unknown = a.position;
  if (
    !Array.isArray(pos) ||
    pos.length !== 2 ||
    typeof pos[0] !== 'number' ||
    typeof pos[1] !== 'number' ||
    !Number.isFinite(pos[0]) ||
    !Number.isFinite(pos[1])
  ) {
    return fail('position', 'Invalid position: must be a pair of finite numbers [x, y]');
  }
  const value: { designId: string; bedId: string; plantId: string; position: Point; keep?: boolean } = {
    designId: a.design_id as string,
    bedId: a.bed_id as string,
    plantId: a.plant_id as string,
    position: [pos[0], pos[1]],
  };
  if (a.keep !== undefined) value.keep = a.keep as boolean;
  return { ok: true, value };
}

export function validateCheckDesign(args: unknown): ValidationResult<{ designId: string }> {
  const a = asRecord(args);
  const err = checkDesignId(a);
  if (err) return { ok: false, error: err };
  return { ok: true, value: { designId: a.design_id as string } };
}

export function validateGetSunMap(
  args: unknown,
): ValidationResult<{ designId: string; season: 'winter' | 'summer'; cell: number }> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  if (a.season !== 'winter' && a.season !== 'summer') {
    return fail('season', 'Invalid season: must be "winter" or "summer"');
  }
  let cell = 1;
  if (a.cell !== undefined) {
    if (typeof a.cell !== 'number' || !Number.isFinite(a.cell) || a.cell < 0.5 || a.cell > 2) {
      return fail('cell', 'Invalid cell: must be a number from 0.5 to 2 (metres)');
    }
    cell = a.cell;
  }
  return { ok: true, value: { designId: a.design_id as string, season: a.season, cell } };
}

export function validateClearPlants(args: unknown): ValidationResult<{ designId: string }> {
  const a = asRecord(args);
  const err = checkDesignId(a);
  if (err) return { ok: false, error: err };
  return { ok: true, value: { designId: a.design_id as string } };
}
