import polygonClipping from 'polygon-clipping';
import { log } from '../log.js';
import type { Point, Tree } from '../types.js';
import { compassToPage } from './pageDirection.js';
import type { SunSample } from './sunPosition.js';

/** Longest shadow projection, used when the sun is almost on the horizon. */
export const MAX_SHADOW_LENGTH_M = 200;
const LOW_ALTITUDE_DEG = 1;

/** Andrew's monotone chain; counter-clockwise hull. */
function convexHull(points: Point[]): Point[] {
  const pts = [...points].sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const cross = (o: Point, a: Point, b: Point) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const build = (input: Point[]): Point[] => {
    const out: Point[] = [];
    for (const p of input) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...build(pts), ...build([...pts].reverse())];
}

/**
 * Page-space offset [dx, dy] of a shadow cast by something of the given height:
 * length height / tan(altitude), capped at MAX_SHADOW_LENGTH_M, pointing away from the sun.
 */
function shadowOffset(height: number, sample: SunSample, northAngle: number): Point {
  const altitudeRad = (sample.altitudeDeg * Math.PI) / 180;
  const length =
    sample.altitudeDeg < LOW_ALTITUDE_DEG
      ? MAX_SHADOW_LENGTH_M
      : Math.min(height / Math.tan(altitudeRad), MAX_SHADOW_LENGTH_M);

  // The shadow falls on the side facing away from the sun.
  const pageDeg = compassToPage(sample.azimuthDeg + 180, northAngle);
  const pageRad = (pageDeg * Math.PI) / 180;
  return [Math.sin(pageRad) * length, Math.cos(pageRad) * length];
}

const CANOPY_SEGMENTS = 24;

/**
 * Shadow of a Tree's raised canopy for one sun sample: only the canopy disc
 * (radius spread / 2 at the trunk), translated away from the sun by
 * height / tan(altitude). Never unioned with the trunk footprint. Returns []
 * when the sun is down or the height is 0.
 */
export function treeShadowPolygon(tree: Tree, sample: SunSample, northAngle: number): Point[] {
  if (!sample.sunUp || !(tree.height > 0)) return [];
  const [dx, dy] = shadowOffset(tree.height, sample, northAngle);
  const r = tree.spread / 2;
  const [px, py] = tree.position;
  const out: Point[] = [];
  for (let i = 0; i < CANOPY_SEGMENTS; i++) {
    const a = (2 * Math.PI * i) / CANOPY_SEGMENTS;
    out.push([px + dx + r * Math.cos(a), py + dy + r * Math.sin(a)]);
  }
  return out;
}

/**
 * Shadow of a Structure for one sun sample: the area swept by the polygon as it is
 * projected away from the sun. Returns [] when the sun is down or the height is 0.
 * Enclosures are skipped by the caller. Page coordinates: x right, y up, page
 * angles clockwise from the top of the page.
 */
export function shadowPolygon(
  structurePolygon: Point[],
  effectiveHeight: number,
  sample: SunSample,
  northAngle: number,
): Point[] {
  if (!sample.sunUp || !(effectiveHeight > 0) || structurePolygon.length < 3) return [];

  const [dx, dy] = shadowOffset(effectiveHeight, sample, northAngle);

  const projected: Point[] = structurePolygon.map(([x, y]) => [x + dx, y + dy]);
  const ring = (pts: Point[]): [number, number][] => [...pts, pts[0]!];

  // Original, projected copy, and one quad per edge so concave shapes sweep correctly.
  const pieces: [number, number][][][] = [[ring(structurePolygon)], [ring(projected)]];
  const n = structurePolygon.length;
  for (let i = 0; i < n; i++) {
    const a = structurePolygon[i]!;
    const b = structurePolygon[(i + 1) % n]!;
    const pa = projected[i]!;
    const pb = projected[(i + 1) % n]!;
    // Skip degenerate quads: an edge parallel to the shadow direction sweeps zero area,
    // and polygon-clipping can throw on such rings. The original and projected
    // polygons already cover that edge.
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const cross = ex * dy - ey * dx;
    const scale = Math.hypot(ex, ey) * Math.hypot(dx, dy);
    if (!(Math.abs(cross) > 1e-9 * scale) || Math.abs(cross) < 1e-12) continue;
    pieces.push([ring([a, b, pb, pa])]);
  }

  const [first, ...rest] = pieces;
  let union: ReturnType<typeof polygonClipping.union>;
  try {
    union = polygonClipping.union(first as never, ...(rest as never[]));
  } catch (err) {
    // Near-degenerate geometry: fall back to the convex hull of the polygon and its projection.
    log(
      `shadowPolygon: polygon union failed, using convex hull fallback (${err instanceof Error ? err.message : String(err)})`,
    );
    return convexHull([...structurePolygon, ...projected]);
  }
  if (union.length === 0) return [];

  // Keep the largest outer ring (the swept area is connected, so normally only one).
  let best: [number, number][] = [];
  let bestArea = -1;
  for (const poly of union) {
    const outer = poly[0]!;
    let area = 0;
    for (let i = 0; i < outer.length - 1; i++) {
      area += outer[i]![0] * outer[i + 1]![1] - outer[i + 1]![0] * outer[i]![1];
    }
    area = Math.abs(area) / 2;
    if (area > bestArea) {
      bestArea = area;
      best = outer;
    }
  }
  return best.slice(0, -1).map(([x, y]) => [x, y] as Point);
}
