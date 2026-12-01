import { containedIn, edgeToEdgeDistance, EPS, sharesInterior } from './geometry.js';
import { violatesPoolClearZone, POOL_CLEAR_OUTSIDE_M } from './poolClearZone.js';
import { getSunMap } from './sunMap.js';
import type { SunMap } from './sunMap.js';
import type { Design, Point, Structure } from './types.js';

/** Default number of candidates returned. */
export const FIND_SPOT_DEFAULT_LIMIT = 3;
/** Side of the placement lattice, metres. Candidates start on this lattice. */
export const FIND_SPOT_LATTICE = 0.5;
/** Side of the sun-map cells used for the mean sun hours. */
export const FIND_SPOT_SUN_CELL = 0.5;
/** Distances to `near_id` are compared in steps of this size, so sun can break near-ties. */
const DISTANCE_STEP = FIND_SPOT_LATTICE;

export interface FindSpotInput {
  width: number;
  depth: number;
  /** Area id or name. */
  area?: string;
  minWinterHours?: number;
  minSummerHours?: number;
  /** Structure id, window id, or Area id or name. */
  nearId?: string;
  limit?: number;
}

export interface Candidate {
  /** Lower-left corner, metres, page coordinates. */
  x: number;
  y: number;
  /** Extent along x and along y for this rotation. */
  width: number;
  depth: number;
  rotation: 0 | 90;
  meanWinterHours: number;
  meanSummerHours: number;
  distanceToNear: number | null;
}

export type FindSpotResult =
  | { ok: true; candidates: Candidate[]; reason?: string }
  | { ok: false; kind: 'invalid_input' | 'unknown_area' | 'unknown_near'; message: string };

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Mean sun hours of a rectangle for the two seasons, built from sun maps that are computed once. */
export interface SunLookups {
  winter: (r: Rect) => number;
  summer: (r: Rect) => number;
}

/** Extra inputs a batch shares between its requests. Both are optional; absent means "as in the single form". */
export interface FindSpotShared {
  /** Sun lookups built once for the whole call. */
  sun?: SunLookups;
  /** Rectangles that a candidate must also stay clear of (the first candidates of earlier requests). */
  blocked?: readonly Rect[];
}

const rectPolygon = (r: Rect): Point[] => [
  [r.x0, r.y0],
  [r.x1, r.y0],
  [r.x1, r.y1],
  [r.x0, r.y1],
];

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const round2 = (n: number): number => Math.round(n * 100) / 100;
const metres = (n: number): string => String(Number(n.toFixed(2)));

function bboxOf(points: Point[]): Rect {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of points) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

/** True when the polygon is an axis-aligned rectangle (so its bounding box is exact). */
function isAxisRect(points: Point[]): boolean {
  const ring = points.length === 5 && points[0]![0] === points[4]![0] && points[0]![1] === points[4]![1]
    ? points.slice(0, 4)
    : points;
  if (ring.length !== 4) return false;
  const b = bboxOf(ring);
  const area = (b.x1 - b.x0) * (b.y1 - b.y0);
  let s = 0;
  for (let i = 0; i < 4; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % 4]!;
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(Math.abs(s / 2) - area) <= 1e-9 && ring.every(([x, y]) => (x === b.x0 || x === b.x1) && (y === b.y0 || y === b.y1));
}

/** Interiors overlap by more than a sliver. */
function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x0 < b.x1 - EPS && a.x1 > b.x0 + EPS && a.y0 < b.y1 - EPS && a.y1 > b.y0 + EPS;
}

function rectGap(a: Rect, b: Rect): number {
  const dx = Math.max(a.x0 - b.x1, b.x0 - a.x1, 0);
  const dy = Math.max(a.y0 - b.y1, b.y0 - a.y1, 0);
  return Math.hypot(dx, dy);
}

function pointRectGap(p: Point, r: Rect): number {
  const dx = Math.max(r.x0 - p[0], 0, p[0] - r.x1);
  const dy = Math.max(r.y0 - p[1], 0, p[1] - r.y1);
  return Math.hypot(dx, dy);
}

interface PolygonObstacle {
  polygon: Point[];
  box: Rect;
  exact: boolean;
}

interface CircleObstacle {
  x: number;
  y: number;
  r: number;
}

type NearTarget =
  | { kind: 'polygon'; polygon: Point[]; box: Rect }
  | { kind: 'point'; point: Point }
  | { kind: 'rect'; rect: Rect };

function areaRect(a: { x: number; y: number; width: number; depth: number }): Rect {
  return { x0: a.x, y0: a.y, x1: a.x + a.width, y1: a.y + a.depth };
}

function invalid(name: string, rule: string): FindSpotResult {
  return { ok: false, kind: 'invalid_input', message: `${name} ${rule}.` };
}

function isPositiveNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0;
}

function isNonNegativeNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0;
}

/** Sun hours of a rectangle: the mean over the sun-map cells whose centres lie inside it. */
function makeSunLookup(map: SunMap, box: Rect): (r: Rect) => number {
  const cs = map.cellSize;
  const cols = Math.max(1, Math.ceil((box.x1 - box.x0) / cs) + 1);
  const rows = Math.max(1, Math.ceil((box.y1 - box.y0) / cs) + 1);
  const grid = new Float64Array(cols * rows).fill(Number.NaN);
  for (const c of map.cells) {
    const i = Math.round((c.x - box.x0) / cs - 0.5);
    const j = Math.round((c.y - box.y0) / cs - 0.5);
    if (i >= 0 && i < cols && j >= 0 && j < rows) grid[j * cols + i] = c.hours;
  }
  return (r: Rect): number => {
    const i0 = Math.max(0, Math.ceil((r.x0 - box.x0) / cs - 0.5 - 1e-9));
    const i1 = Math.min(cols - 1, Math.floor((r.x1 - box.x0) / cs - 0.5 + 1e-9));
    const j0 = Math.max(0, Math.ceil((r.y0 - box.y0) / cs - 0.5 - 1e-9));
    const j1 = Math.min(rows - 1, Math.floor((r.y1 - box.y0) / cs - 0.5 + 1e-9));
    let total = 0;
    let count = 0;
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const h = grid[j * cols + i]!;
        if (!Number.isNaN(h)) {
          total += h;
          count += 1;
        }
      }
    }
    if (count > 0) return total / count;
    // No cell centre inside: use the nearest cell to the middle of the rectangle.
    const cx = (r.x0 + r.x1) / 2;
    const cy = (r.y0 + r.y1) / 2;
    let best = Infinity;
    let hours = 0;
    for (const c of map.cells) {
      const d = Math.hypot(c.x - cx, c.y - cy);
      if (d < best) {
        best = d;
        hours = c.hours;
      }
    }
    return hours;
  };
}

/** Builds the winter and summer sun lookups for the lot. This is the only place find_spot computes sun maps. */
export function createSunLookups(design: Design, year: number): SunLookups {
  const lotBox = bboxOf(design.lotBoundary);
  return {
    winter: makeSunLookup(getSunMap(design, 'winter', FIND_SPOT_SUN_CELL, year), lotBox),
    summer: makeSunLookup(getSunMap(design, 'summer', FIND_SPOT_SUN_CELL, year), lotBox),
  };
}

/**
 * Finds up to `limit` places for a width x depth rectangle (either way round) that lie inside the
 * lot (and the Area), clear of solid structures, beds, kept items, trees and the pool clear zone.
 * Candidates sit on a 0.5 m lattice. They are ranked: meets the sun minimums, then nearest to
 * `nearId` (in 0.5 m steps), then most winter sun. Pure and deterministic. It never changes the design.
 */
export function findSpot(
  design: Design,
  input: FindSpotInput,
  year: number = new Date().getFullYear(),
  shared: FindSpotShared = {},
): FindSpotResult {
  const { width, depth } = input;
  if (!isPositiveNumber(width)) return invalid('width', 'must be a number greater than 0');
  if (!isPositiveNumber(depth)) return invalid('depth', 'must be a number greater than 0');
  if (input.limit !== undefined && !(Number.isInteger(input.limit) && input.limit >= 1)) {
    return invalid('limit', 'must be a whole number of 1 or more');
  }
  if (input.minWinterHours !== undefined && !isNonNegativeNumber(input.minWinterHours)) {
    return invalid('min_winter_hours', 'must be a number of 0 or more');
  }
  if (input.minSummerHours !== undefined && !isNonNegativeNumber(input.minSummerHours)) {
    return invalid('min_summer_hours', 'must be a number of 0 or more');
  }
  const limit = input.limit ?? FIND_SPOT_DEFAULT_LIMIT;

  const areas = design.areas ?? [];
  let area: Rect | undefined;
  if (input.area !== undefined) {
    const hit = areas.find((a) => a.id === input.area) ?? areas.find((a) => a.name === input.area);
    if (!hit) {
      const names = areas.map((a) => `${a.name} (${a.id})`).join(', ') || '(none)';
      return { ok: false, kind: 'unknown_area', message: `No area "${input.area}" in this design. Areas: ${names}.` };
    }
    area = areaRect(hit);
  }

  let near: NearTarget | undefined;
  if (input.nearId !== undefined) {
    const s = design.structures.find((x) => x.id === input.nearId) ?? design.structures.find((x) => x.name === input.nearId);
    const w = (design.windows ?? []).find((x) => x.id === input.nearId) ?? (design.windows ?? []).find((x) => x.name === input.nearId);
    const a = areas.find((x) => x.id === input.nearId) ?? areas.find((x) => x.name === input.nearId);
    if (s) near = { kind: 'polygon', polygon: s.polygon, box: bboxOf(s.polygon) };
    else if (w) near = { kind: 'point', point: w.position };
    else if (a) near = { kind: 'rect', rect: areaRect(a) };
    else {
      const ids = [
        ...design.structures.map((x) => `${x.name} (${x.id})`),
        ...(design.windows ?? []).map((x) => `${x.name} (${x.id})`),
        ...areas.map((x) => `${x.name} (${x.id})`),
      ].join(', ') || '(none)';
      return { ok: false, kind: 'unknown_near', message: `No structure, window or area "${input.nearId}" in this design. Valid: ${ids}.` };
    }
  }

  const lot = design.lotBoundary;
  if (lot.length < 3) return { ok: true, candidates: [], reason: noSpotReason(width, depth, input.area) };
  const lotBox = bboxOf(lot);
  const lotIsRect = isAxisRect(lot);

  // Obstacles.
  const polygonObstacles: PolygonObstacle[] = [];
  const addPolygon = (polygon: Point[]): void => {
    if (polygon.length >= 3) polygonObstacles.push({ polygon, box: bboxOf(polygon), exact: isAxisRect(polygon) });
  };
  for (const s of design.structures) {
    if (s.type === 'pool_fence') continue; // handled by the clear zone
    if (s.type === 'lawn' && s.keep !== true) continue; // a lawn can be built over unless kept
    addPolygon(s.polygon);
  }
  for (const b of design.beds) addPolygon(b.polygon);
  const circles: CircleObstacle[] = [];
  for (const t of design.trees ?? []) {
    // A kept tree blocks its canopy. Any tree blocks its trunk.
    circles.push({ x: t.position[0], y: t.position[1], r: t.keep === true ? t.spread / 2 : 0 });
  }
  for (const p of design.plantPlacements) {
    if (p.keep === true) circles.push({ x: p.position[0], y: p.position[1], r: p.spread / 2 });
  }
  const fences: { polygon: Point[]; reach: Rect }[] = design.structures
    .filter((s: Structure) => s.type === 'pool_fence' && s.polygon.length >= 3)
    .map((s) => {
      const b = bboxOf(s.polygon);
      const m = POOL_CLEAR_OUTSIDE_M + 1e-6;
      return { polygon: s.polygon, reach: { x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m } };
    });

  const blocked = shared.blocked ?? [];
  const legal = (r: Rect): boolean => {
    for (const b of blocked) if (rectsOverlap(r, b)) return false;
    if (r.x0 < lotBox.x0 - EPS || r.y0 < lotBox.y0 - EPS || r.x1 > lotBox.x1 + EPS || r.y1 > lotBox.y1 + EPS) return false;
    if (area && (r.x0 < area.x0 - EPS || r.y0 < area.y0 - EPS || r.x1 > area.x1 + EPS || r.y1 > area.y1 + EPS)) return false;
    for (const o of polygonObstacles) {
      if (!rectsOverlap(r, o.box)) continue;
      if (o.exact) return false;
      if (sharesInterior(rectPolygon(r), o.polygon)) return false;
    }
    for (const c of circles) {
      const gap = pointRectGap([c.x, c.y], r);
      if (c.r === 0 ? gap === 0 : gap < c.r - EPS) return false;
    }
    for (const f of fences) {
      if (!rectsOverlap(r, f.reach)) continue;
      if (violatesPoolClearZone(rectPolygon(r), f.polygon)) return false;
    }
    if (!lotIsRect && !containedIn(rectPolygon(r), lot)) return false;
    return true;
  };

  // The two sun maps are computed once per call (or once per batch) and reused for every candidate.
  const sun = shared.sun ?? createSunLookups(design, year);
  const winterLookup = sun.winter;
  const summerLookup = sun.summer;

  const distanceTo = (r: Rect): number | null => {
    if (!near) return null;
    if (near.kind === 'point') return pointRectGap(near.point, r);
    if (near.kind === 'rect') return rectGap(r, near.rect);
    if (rectsOverlap(r, near.box)) return 0;
    return edgeToEdgeDistance(rectPolygon(r), near.polygon);
  };

  const all: (Candidate & { distanceKey: number; meets: boolean })[] = [];
  const sizes: { w: number; d: number; rotation: 0 | 90 }[] = [{ w: width, d: depth, rotation: 0 }];
  if (width !== depth) sizes.push({ w: depth, d: width, rotation: 90 });
  for (const size of sizes) {
    const nx = Math.floor((lotBox.x1 - lotBox.x0 - size.w) / FIND_SPOT_LATTICE + 1e-9);
    const ny = Math.floor((lotBox.y1 - lotBox.y0 - size.d) / FIND_SPOT_LATTICE + 1e-9);
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= nx; i++) {
        const x0 = lotBox.x0 + i * FIND_SPOT_LATTICE;
        const y0 = lotBox.y0 + j * FIND_SPOT_LATTICE;
        const r: Rect = { x0, y0, x1: x0 + size.w, y1: y0 + size.d };
        if (!legal(r)) continue;
        const winter = winterLookup(r);
        const summer = summerLookup(r);
        const dist = distanceTo(r);
        const meets =
          (input.minWinterHours === undefined || winter >= input.minWinterHours) &&
          (input.minSummerHours === undefined || summer >= input.minSummerHours);
        all.push({
          x: round3(x0),
          y: round3(y0),
          width: size.w,
          depth: size.d,
          rotation: size.rotation,
          meanWinterHours: winter,
          meanSummerHours: summer,
          distanceToNear: dist === null ? null : round2(dist),
          distanceKey: dist === null ? 0 : Math.round(dist / DISTANCE_STEP),
          meets,
        });
      }
    }
  }

  all.sort(
    (a, b) =>
      Number(b.meets) - Number(a.meets) ||
      a.distanceKey - b.distanceKey ||
      b.meanWinterHours - a.meanWinterHours ||
      a.y - b.y ||
      a.x - b.x ||
      a.rotation - b.rotation,
  );

  // Pick distinct options: a candidate may not overlap one that is already picked.
  const picked: (typeof all)[number][] = [];
  for (const c of all) {
    if (picked.length >= limit) break;
    const box: Rect = { x0: c.x, y0: c.y, x1: c.x + c.width, y1: c.y + c.depth };
    if (picked.some((p) => rectsOverlap(box, { x0: p.x, y0: p.y, x1: p.x + p.width, y1: p.y + p.depth }))) continue;
    picked.push(c);
  }

  const candidates: Candidate[] = picked.map(({ distanceKey: _k, meets: _m, ...c }) => c);
  if (candidates.length === 0) {
    return { ok: true, candidates, reason: noSpotReason(width, depth, input.area) };
  }
  const anyMinimum = input.minWinterHours !== undefined || input.minSummerHours !== undefined;
  if (anyMinimum && !picked[0]!.meets) {
    return {
      ok: true,
      candidates,
      reason: 'No spot meets the sun minimums; these are the best available.',
    };
  }
  return { ok: true, candidates };
}

/** Reads the tool arguments (snake_case) into a FindSpotInput, naming the first input that is wrong. */
export function parseFindSpotArgs(
  args: unknown,
): { ok: true; input: FindSpotInput } | { ok: false; message: string } {
  const a = (typeof args === 'object' && args !== null ? args : {}) as Record<string, unknown>;
  const bad = (name: string, rule: string): { ok: false; message: string } => ({ ok: false, message: `${name} ${rule}.` });
  if (!isPositiveNumber(a.width)) return bad('width', 'must be a number greater than 0');
  if (!isPositiveNumber(a.depth)) return bad('depth', 'must be a number greater than 0');
  const input: FindSpotInput = { width: a.width, depth: a.depth };
  if (a.area !== undefined) {
    if (typeof a.area !== 'string' || a.area === '') return bad('area', 'must be an area id or name');
    input.area = a.area;
  }
  if (a.near_id !== undefined) {
    if (typeof a.near_id !== 'string' || a.near_id === '') return bad('near_id', 'must be a structure, window or area id');
    input.nearId = a.near_id;
  }
  if (a.min_winter_hours !== undefined) {
    if (!isNonNegativeNumber(a.min_winter_hours)) return bad('min_winter_hours', 'must be a number of 0 or more');
    input.minWinterHours = a.min_winter_hours;
  }
  if (a.min_summer_hours !== undefined) {
    if (!isNonNegativeNumber(a.min_summer_hours)) return bad('min_summer_hours', 'must be a number of 0 or more');
    input.minSummerHours = a.min_summer_hours;
  }
  if (a.limit !== undefined) {
    if (typeof a.limit !== 'number' || !Number.isInteger(a.limit) || a.limit < 1) {
      return bad('limit', 'must be a whole number of 1 or more');
    }
    input.limit = a.limit;
  }
  return { ok: true, input };
}

/** Most requests one batch call may hold. */
export const FIND_SPOT_MAX_BATCH = 10;

/** One parsed entry of a batch: its label and the same input the single form takes. */
export interface FindSpotBatchRequest {
  label: string;
  input: FindSpotInput;
}

/** Input fields of the single form; none of them may appear next to `requests`. */
const SINGLE_FORM_FIELDS = ['width', 'depth', 'area', 'near_id', 'min_winter_hours', 'min_summer_hours', 'limit'] as const;

/**
 * Reads the batch form (`requests`) of the tool arguments. Call it only when `requests` is present.
 * The first problem wins and its message names the field with its index, for example `requests[2].width`.
 */
export function parseFindSpotBatchArgs(
  args: unknown,
): { ok: true; requests: FindSpotBatchRequest[] } | { ok: false; message: string } {
  const a = (typeof args === 'object' && args !== null ? args : {}) as Record<string, unknown>;
  for (const field of SINGLE_FORM_FIELDS) {
    if (a[field] !== undefined) return { ok: false, message: `requests cannot be combined with ${field}; use one form.` };
  }
  const list = a.requests;
  if (!Array.isArray(list) || list.length < 1 || list.length > FIND_SPOT_MAX_BATCH) {
    return { ok: false, message: `requests must be a list of 1 to ${FIND_SPOT_MAX_BATCH} entries.` };
  }
  const seen = new Set<string>();
  const requests: FindSpotBatchRequest[] = [];
  for (let i = 0; i < list.length; i++) {
    const entry: unknown = list[i];
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return { ok: false, message: `requests[${i}] must be an object.` };
    }
    const label = (entry as Record<string, unknown>).label;
    if (typeof label !== 'string' || label.trim() === '') {
      return { ok: false, message: `requests[${i}].label must be a non-empty string.` };
    }
    if (seen.has(label)) return { ok: false, message: `requests[${i}].label "${label}" is used more than once.` };
    seen.add(label);
    const parsed = parseFindSpotArgs(entry);
    if (!parsed.ok) return { ok: false, message: `requests[${i}].${parsed.message}` };
    requests.push({ label, input: parsed.input });
  }
  return { ok: true, requests };
}

/** The result for one label of a batch. */
export interface FindSpotBatchEntry {
  label: string;
  candidates: Candidate[];
  reason?: string;
  /** Labels of earlier requests whose first candidate this request was kept clear of, in request order. */
  keptClearOf: string[];
}

export type FindSpotBatchResult =
  | { ok: true; results: FindSpotBatchEntry[] }
  | { ok: false; kind: 'invalid_input' | 'unknown_area' | 'unknown_near'; message: string };

/**
 * Runs the requests in order with one pair of sun maps. Candidates for a later request never overlap
 * the first candidate of an earlier request, so the first candidates can be used together.
 * A request with no candidate blocks nothing. The first request that errors fails the whole call.
 */
export function findSpotBatch(
  design: Design,
  requests: readonly FindSpotBatchRequest[],
  year: number = new Date().getFullYear(),
): FindSpotBatchResult {
  const lot = design.lotBoundary;
  // With fewer than 3 lot points findSpot returns no candidates before it needs any sun map.
  const sun = lot.length < 3 ? undefined : createSunLookups(design, year);
  const blocked: Rect[] = [];
  const primaries: string[] = [];
  const results: FindSpotBatchEntry[] = [];
  for (let i = 0; i < requests.length; i++) {
    const { label, input } = requests[i]!;
    const found = findSpot(design, input, year, { ...(sun ? { sun } : {}), blocked });
    if (!found.ok) {
      return { ok: false, kind: found.kind, message: `requests[${i}] ("${label}"): ${found.message}` };
    }
    results.push({
      label,
      candidates: found.candidates,
      ...(found.reason !== undefined ? { reason: found.reason } : {}),
      keptClearOf: [...primaries],
    });
    const first = found.candidates[0];
    if (first !== undefined) {
      blocked.push({ x0: first.x, y0: first.y, x1: first.x + first.width, y1: first.y + first.depth });
      primaries.push(label);
    }
  }
  return { ok: true, results };
}

function noSpotReason(width: number, depth: number, area: string | undefined): string {
  const where = area !== undefined ? ` in "${area}"` : '';
  return `No ${metres(width)} m by ${metres(depth)} m spot${where} is free of structures, beds, kept items and the pool clear zone.`;
}
