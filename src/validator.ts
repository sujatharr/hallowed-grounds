import type { AlongInput, AlongPosition, AlongSide } from './alongBed.js';
import { isValidDesignId } from './ids.js';
import { MAX_STRUCTURE_HEIGHT, MIN_STRUCTURE_HEIGHT } from './structureHeight.js';
import { ENCLOSURE_TYPES, OBSTACLE_TYPES } from './types.js';
import type { Point, StructureType, Surface } from './types.js';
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
const STRUCTURE_TYPES: readonly StructureType[] = [...OBSTACLE_TYPES, ...ENCLOSURE_TYPES];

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

export function validateAddStructure(
  args: unknown,
): ValidationResult<{
  designId: string;
  name: string;
  type: StructureType;
  polygon: Point[];
  height?: number;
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
  const value: {
    designId: string;
    name: string;
    type: StructureType;
    polygon: Point[];
    height?: number;
  } = {
    designId: a.design_id as string,
    name: a.name,
    type: a.type as StructureType,
    polygon: poly.value,
  };
  if (a.height !== undefined) value.height = a.height as number;
  return { ok: true, value };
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

export function validateSuggestPlants(args: unknown): ValidationResult<{
  designId: string;
  bedId: string;
  petSafe?: boolean;
  edible?: boolean;
  native?: boolean;
  lowWater?: boolean;
  tags?: Tag[];
}> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
  const bedErr = checkNonEmptyString('bed_id', a.bed_id);
  if (bedErr) return { ok: false, error: bedErr };
  const value: {
    designId: string;
    bedId: string;
    petSafe?: boolean;
    edible?: boolean;
    native?: boolean;
    lowWater?: boolean;
    tags?: Tag[];
  } = { designId: a.design_id as string, bedId: a.bed_id as string };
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
): ValidationResult<{ designId: string; bedId: string; plantId: string; position: Point }> {
  const a = asRecord(args);
  const idErr = checkDesignId(a);
  if (idErr) return { ok: false, error: idErr };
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
  return {
    ok: true,
    value: {
      designId: a.design_id as string,
      bedId: a.bed_id as string,
      plantId: a.plant_id as string,
      position: [pos[0], pos[1]],
    },
  };
}

export function validateCheckDesign(args: unknown): ValidationResult<{ designId: string }> {
  const a = asRecord(args);
  const err = checkDesignId(a);
  if (err) return { ok: false, error: err };
  return { ok: true, value: { designId: a.design_id as string } };
}

export function validateClearPlants(args: unknown): ValidationResult<{ designId: string }> {
  const a = asRecord(args);
  const err = checkDesignId(a);
  if (err) return { ok: false, error: err };
  return { ok: true, value: { designId: a.design_id as string } };
}
