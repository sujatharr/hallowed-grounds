import { resolveHeight } from '../structureHeight.js';
import { castsShade, isEnclosureType } from '../types.js';
import type { Design, EnclosureType, Point, Tree, TreeKind } from '../types.js';
import type { Location } from './location.js';
import { locationForPostcode } from './location.js';
import { shadowPolygon, treeShadowPolygon } from './shadow.js';
import { sampleSunDay } from './sunPosition.js';
import type { AnalysisDate, SunSample } from './sunPosition.js';

export const TRANSMISSION: Record<EnclosureType, number> = {
  shade_house: 0.5,
  netted_enclosure: 0.9,
  glasshouse: 1.0,
};

/** Fraction of sun that passes through a tree's shadow, by kind. Defined only here. */
export const TREE_TRANSMISSION: Record<TreeKind, number> = {
  palm: 0.5,
  broadleaf: 0,
  conifer: 0,
};

export interface EnclosureInfo {
  polygon: Point[];
  transmission: number;
}

export interface ShadowCaster {
  id?: string;
  polygon: Point[];
  effectiveHeight: number;
  isEnclosure: boolean;
  /** Present for tree casters: the shadow is the raised canopy disc, not an extruded footprint. */
  tree?: Tree;
  /** Fraction of sun let through inside this caster's shadow. Absent means 0 (fully shaded). */
  transmission?: number;
}

/** One caster per tree. Sample weight inside the shadow is TREE_TRANSMISSION[kind]. */
export function treeShadowCasters(design: Design): ShadowCaster[] {
  return (design.trees ?? []).map((t) => ({
    id: t.id,
    polygon: [],
    effectiveHeight: t.height,
    isEnclosure: false,
    tree: t,
    transmission: TREE_TRANSMISSION[t.kind],
  }));
}

/** One caster per structure. Enclosures are marked with `isEnclosure` (they cast no shadow). */
export function shadowCastersFor(design: Design): ShadowCaster[] {
  return design.structures.map((s) => ({
    id: s.id,
    polygon: s.polygon,
    effectiveHeight: resolveHeight(s),
    isEnclosure: !castsShade(s),
  }));
}

/** The casters that actually produce a shadow. */
export function activeShadowCasters(casters: readonly ShadowCaster[]): ShadowCaster[] {
  return casters.filter((c) => !c.isEnclosure);
}

const MAX_GRID_SPACING = 0.5;
const SAMPLE_HOURS = 0.5;
const EPS = 1e-9;

/** Point in polygon, boundary counts as inside. */
function pointInPolygon(p: Point, poly: readonly Point[]): boolean {
  const [px, py] = p;
  const n = poly.length;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    // On-segment check.
    const cross = (px - xi) * (yj - yi) - (py - yi) * (xj - xi);
    if (
      Math.abs(cross) <= EPS &&
      px >= Math.min(xi, xj) - EPS && px <= Math.max(xi, xj) + EPS &&
      py >= Math.min(yi, yj) - EPS && py <= Math.max(yi, yj) + EPS
    ) {
      return true;
    }
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function openRing(poly: readonly Point[]): Point[] {
  if (poly.length > 1) {
    const f = poly[0]!;
    const l = poly[poly.length - 1]!;
    if (f[0] === l[0] && f[1] === l[1]) return poly.slice(0, -1);
  }
  return poly.slice();
}

export function centroid(poly: readonly Point[]): Point {
  let a = 0;
  let cx = 0;
  let cy = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const [x0, y0] = poly[i]!;
    const [x1, y1] = poly[(i + 1) % n]!;
    const w = x0 * y1 - x1 * y0;
    a += w;
    cx += (x0 + x1) * w;
    cy += (y0 + y1) * w;
  }
  if (Math.abs(a) < EPS) {
    const sx = poly.reduce((s, p) => s + p[0], 0) / n;
    const sy = poly.reduce((s, p) => s + p[1], 0) / n;
    return [sx, sy];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

/** Bed vertices plus an interior grid with spacing <= 0.5 m; the centroid when the grid is empty. */
export function samplePoints(bedPolygon: Point[]): Point[] {
  const ring = openRing(bedPolygon);
  if (ring.length === 0) return [];
  const points: Point[] = ring.map(([x, y]) => [x, y] as Point);

  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const nx = Math.max(1, Math.ceil((maxX - minX) / MAX_GRID_SPACING - EPS));
  const ny = Math.max(1, Math.ceil((maxY - minY) / MAX_GRID_SPACING - EPS));
  const dx = (maxX - minX) / nx;
  const dy = (maxY - minY) / ny;

  let interior = 0;
  if (ring.length >= 3) {
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < ny; j++) {
        const p: Point = [minX + (i + 0.5) * dx, minY + (j + 0.5) * dy];
        if (pointInPolygon(p, ring)) {
          points.push(p);
          interior++;
        }
      }
    }
  }
  if (interior === 0) points.push(centroid(ring));
  return points;
}

interface PreparedShadow {
  polygon: Point[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** Sample weight multiplier for a point inside this shadow. */
  transmission: number;
}

function prepare(polygon: Point[], transmission = 0): PreparedShadow {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [x, y] of polygon) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { polygon, minX, maxX, minY, maxY, transmission };
}

function inShadow(p: Point, s: PreparedShadow): boolean {
  return (
    p[0] >= s.minX - EPS && p[0] <= s.maxX + EPS &&
    p[1] >= s.minY - EPS && p[1] <= s.maxY + EPS &&
    pointInPolygon(p, s.polygon)
  );
}

/** Shadow polygons for every sun-up sample, computed once per date (enclosures skipped). */
function shadowsPerSample(
  casters: readonly ShadowCaster[],
  samples: readonly SunSample[],
  northAngle: number,
): PreparedShadow[][] {
  const out: PreparedShadow[][] = [];
  const active = activeShadowCasters(casters);
  for (const sample of samples) {
    if (!sample.sunUp) continue;
    const list: PreparedShadow[] = [];
    for (const c of active) {
      const poly = c.tree
        ? treeShadowPolygon(c.tree, sample, northAngle)
        : shadowPolygon(c.polygon, c.effectiveHeight, sample, northAngle);
      if (poly.length >= 3) list.push(prepare(poly, c.transmission ?? 0));
    }
    out.push(list);
  }
  return out;
}

function litSamples(p: Point, perSample: readonly PreparedShadow[][]): number {
  let count = 0;
  for (const shadows of perSample) {
    // Weights multiply when several shadows cover the point; a fully blocking one gives 0.
    let weight = 1;
    for (const s of shadows) {
      if (inShadow(p, s)) {
        weight *= s.transmission;
        if (weight === 0) break;
      }
    }
    count += weight;
  }
  return count;
}

function transmissionAt(p: Point, enclosures: readonly EnclosureInfo[]): number {
  for (const e of enclosures) {
    if (pointInPolygon(p, e.polygon)) return e.transmission;
  }
  return 1;
}

/** Sun_Hours for one point on one date. `structures` may include enclosures; they cast no shadow. */
export function pointSunHours(
  point: Point,
  structures: readonly ShadowCaster[],
  enclosures: readonly EnclosureInfo[],
  location: Location,
  date: AnalysisDate,
  northAngle = 0,
): number {
  const samples = sampleSunDay(location, date);
  const perSample = shadowsPerSample(structures, samples, northAngle);
  return litSamples(point, perSample) * SAMPLE_HOURS * transmissionAt(point, enclosures);
}

/** Mean Sun_Hours over the bed's sample points. Sun and shadows are computed once per call. */
export function bedSunHours(
  bedPolygon: Point[],
  enclosureId: string | undefined,
  design: Design,
  date: AnalysisDate,
): number {
  return bedSunDetail(bedPolygon, enclosureId, design, date).hours;
}

/**
 * Mean Sun_Hours over explicit sample points (used for lawns, whose points exclude beds and
 * structure footprints). Uses the same shadows and enclosure transmission as bed sun hours.
 * Returns undefined when there are no points.
 */
export function pointsSunHours(points: readonly Point[], design: Design, date: AnalysisDate): number | undefined {
  if (points.length === 0) return undefined;
  const samples = sampleSunDay(locationForPostcode(design.postcode), date);
  const casters = [...shadowCastersFor(design), ...treeShadowCasters(design)];
  const perSample = shadowsPerSample(casters, samples, design.northAngle);
  const enclosures: EnclosureInfo[] = design.structures
    .filter((s) => isEnclosureType(s.type))
    .map((s) => ({ polygon: s.polygon, transmission: TRANSMISSION[s.type as EnclosureType] }));
  let total = 0;
  for (const p of points) total += litSamples(p, perSample) * SAMPLE_HOURS * transmissionAt(p, enclosures);
  return total / points.length;
}

/**
 * Sun_Hours for each point, in order, using the same shadows and enclosure transmission as
 * `pointsSunHours`. Shadows are computed once for all points.
 */
export function eachPointSunHours(points: readonly Point[], design: Design, date: AnalysisDate): number[] {
  if (points.length === 0) return [];
  const samples = sampleSunDay(locationForPostcode(design.postcode), date);
  const casters = [...shadowCastersFor(design), ...treeShadowCasters(design)];
  const perSample = shadowsPerSample(casters, samples, design.northAngle);
  const enclosures: EnclosureInfo[] = design.structures
    .filter((s) => isEnclosureType(s.type))
    .map((s) => ({ polygon: s.polygon, transmission: TRANSMISSION[s.type as EnclosureType] }));
  return points.map((p) => litSamples(p, perSample) * SAMPLE_HOURS * transmissionAt(p, enclosures));
}

/** True when the point lies inside the polygon (boundary counts as inside). */
export function isPointInPolygon(p: Point, poly: readonly Point[]): boolean {
  return pointInPolygon(p, poly);
}

/**
 * Mean Sun_Hours over the bed's sample points (`hours`), plus the same mean with
 * transmission 1 (`openSkyHours`). Both use the same shadows and lit-sample counts.
 */
export function bedSunDetail(
  bedPolygon: Point[],
  enclosureId: string | undefined,
  design: Design,
  date: AnalysisDate,
): { hours: number; openSkyHours: number } {
  const points = samplePoints(bedPolygon);
  if (points.length === 0) return { hours: 0, openSkyHours: 0 };

  const location = locationForPostcode(design.postcode);
  const samples = sampleSunDay(location, date);
  const casters = [...shadowCastersFor(design), ...treeShadowCasters(design)];
  const perSample = shadowsPerSample(casters, samples, design.northAngle);

  const enclosures: EnclosureInfo[] = design.structures
    .filter((s) => isEnclosureType(s.type))
    .map((s) => ({ polygon: s.polygon, transmission: TRANSMISSION[s.type as EnclosureType] }));
  const assigned =
    enclosureId === undefined
      ? undefined
      : design.structures.find((s) => s.id === enclosureId && isEnclosureType(s.type));
  const fixedTransmission = assigned ? TRANSMISSION[assigned.type as EnclosureType] : undefined;

  let total = 0;
  let openSkyTotal = 0;
  for (const p of points) {
    const t = fixedTransmission ?? transmissionAt(p, enclosures);
    const lit = litSamples(p, perSample);
    total += lit * SAMPLE_HOURS * t;
    openSkyTotal += lit * SAMPLE_HOURS;
  }
  return { hours: total / points.length, openSkyHours: openSkyTotal / points.length };
}
