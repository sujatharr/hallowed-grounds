import polygonClipping from 'polygon-clipping';
import type { Point } from './types.js';

export const EPS = 1e-9;

type Ring = [number, number][];
type MultiPoly = [number, number][][][];

/** Drop a repeated closing point so rings are always open internally. */
function openRing(ring: Point[]): Ring {
  const r: Ring = ring.map((p) => [p[0], p[1]]);
  if (r.length > 1) {
    const f = r[0];
    const l = r[r.length - 1];
    if (f[0] === l[0] && f[1] === l[1]) r.pop();
  }
  return r;
}

function signedArea(ring: Ring): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    s += x1 * y2 - x2 * y1;
  }
  return s / 2;
}

function multiArea(mp: MultiPoly): number {
  let total = 0;
  for (const poly of mp) {
    poly.forEach((ring, idx) => {
      const a = Math.abs(signedArea(ring.slice(0, -1) as Ring));
      total += idx === 0 ? a : -a;
    });
  }
  return total;
}

function cross(o: Point, a: Point, b: Point): number {
  return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
}

function onSegment(p: Point, a: Point, b: Point): boolean {
  if (Math.abs(cross(a, b, p)) > 1e-12) return false;
  return (
    p[0] >= Math.min(a[0], b[0]) - 1e-12 &&
    p[0] <= Math.max(a[0], b[0]) + 1e-12 &&
    p[1] >= Math.min(a[1], b[1]) - 1e-12 &&
    p[1] <= Math.max(a[1], b[1]) + 1e-12
  );
}

function segmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const d1 = cross(a, b, c);
  const d2 = cross(a, b, d);
  const d3 = cross(c, d, a);
  const d4 = cross(c, d, b);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true;
  }
  return onSegment(c, a, b) || onSegment(d, a, b) || onSegment(a, c, d) || onSegment(b, c, d);
}

function isSelfIntersecting(ring: Ring): boolean {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    for (let j = i + 1; j < n; j++) {
      const adjacent = j === i + 1 || (i === 0 && j === n - 1);
      const c = ring[j];
      const d = ring[(j + 1) % n];
      if (adjacent) {
        // adjacent edges may only share their common vertex (reject folding back)
        if (Math.abs(cross(a, b, d)) <= 1e-12 && j === i + 1) {
          const dot = (a[0] - b[0]) * (d[0] - b[0]) + (a[1] - b[1]) * (d[1] - b[1]);
          if (dot > 0) return true;
        }
        continue;
      }
      if (segmentsIntersect(a, b, c, d)) return true;
    }
  }
  return false;
}

/** A usable polygon has >= 3 vertices, positive area, and no self-intersection. */
function isValidPolygon(ring: Ring): boolean {
  if (ring.length < 3) return false;
  if (ring.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) return false;
  if (Math.abs(signedArea(ring)) <= EPS) return false;
  return !isSelfIntersecting(ring);
}

function toGeom(ring: Ring): [number, number][][] {
  return [ring];
}

export function containedIn(inner: Point[], outer: Point[]): boolean {
  const a = openRing(inner);
  const b = openRing(outer);
  if (!isValidPolygon(a) || !isValidPolygon(b)) return false;
  const diff = polygonClipping.difference(toGeom(a), toGeom(b)) as MultiPoly;
  return multiArea(diff) <= EPS;
}

export function sharesInterior(a: Point[], b: Point[]): boolean {
  const ra = openRing(a);
  const rb = openRing(b);
  if (!isValidPolygon(ra) || !isValidPolygon(rb)) return false;
  const inter = polygonClipping.intersection(toGeom(ra), toGeom(rb)) as MultiPoly;
  return multiArea(inter) > EPS;
}

function pointInPolygon(p: Point, ring: Ring): 'inside' | 'boundary' | 'outside' {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    if (onSegment(p, ring[i], ring[(i + 1) % n])) return 'boundary';
  }
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside ? 'inside' : 'outside';
}

/** True when the point lies inside the polygon or on its boundary. */
export function pointInsideOrOn(p: Point, polygon: Point[]): boolean {
  return pointInPolygon(p, openRing(polygon)) !== 'outside';
}

function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

const round2 = (d: number): number => Math.round(d * 100) / 100;

export function maxOvershoot(
  inner: Point[],
  outer: Point[],
): { edgeIndex: number; distance: number } {
  const a = openRing(inner);
  const lot = openRing(outer);
  const n = lot.length;
  if (n < 2) return { edgeIndex: 0, distance: 0 };

  // Orientation: outward normal is on the right of a CCW edge, left of a CW edge.
  const sign = signedArea(lot) >= 0 ? 1 : -1;
  const normals: Point[] = [];
  for (let i = 0; i < n; i++) {
    const p = lot[i];
    const q = lot[(i + 1) % n];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const len = Math.hypot(dx, dy) || 1;
    normals.push([(sign * dy) / len, (-sign * dx) / len]);
  }

  const outside = a.filter((p) => pointInPolygon(p, lot) === 'outside');

  let bestEdge = -1;
  let bestDist = 0;
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (const p of outside) {
      const d = (p[0] - lot[i][0]) * normals[i][0] + (p[1] - lot[i][1]) * normals[i][1];
      if (d > m) m = d;
    }
    if (m > 0 && m > bestDist) {
      bestDist = m;
      bestEdge = i;
    }
  }
  if (bestEdge >= 0) return { edgeIndex: bestEdge, distance: round2(bestDist) };

  // Fallback: nearest edge to the farthest candidate point.
  let candidates: Point[] = outside;
  if (candidates.length === 0 && isValidPolygon(a) && isValidPolygon(lot)) {
    const diff = polygonClipping.difference(toGeom(a), toGeom(lot)) as MultiPoly;
    candidates = [];
    for (const poly of diff) {
      for (const ring of poly) {
        for (const p of ring.slice(0, -1)) {
          if (pointInPolygon(p, lot) !== 'inside') candidates.push(p);
        }
      }
    }
  }
  let fEdge = 0;
  let fDist = -1;
  for (const p of candidates) {
    let nEdge = 0;
    let nDist = Infinity;
    for (let i = 0; i < n; i++) {
      const d = pointSegmentDistance(p, lot[i], lot[(i + 1) % n]);
      if (d < nDist) {
        nDist = d;
        nEdge = i;
      }
    }
    if (nDist > fDist) {
      fDist = nDist;
      fEdge = nEdge;
    }
  }
  return { edgeIndex: fEdge, distance: round2(Math.max(fDist, 0)) };
}

/** True when the polygons share interior but neither contains the other (they straddle). */
export function crosses(a: Point[], b: Point[]): boolean {
  return sharesInterior(a, b) && !containedIn(a, b) && !containedIn(b, a);
}

/** Shortest distance from a point to the polygon boundary (0 on the boundary). */
export function distanceToBoundary(p: Point, polygon: Point[]): number {
  const ring = openRing(polygon);
  const n = ring.length;
  if (n === 0) return Infinity;
  if (n === 1) return Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]);
  let best = Infinity;
  for (let i = 0; i < n; i++) {
    best = Math.min(best, pointSegmentDistance(p, ring[i], ring[(i + 1) % n]));
  }
  return best;
}

/** Minimum distance between the edges of two polygons; 0 when any edges touch or cross. */
export function edgeToEdgeDistance(a: Point[], b: Point[]): number {
  const ra = openRing(a);
  const rb = openRing(b);
  const na = ra.length;
  const nb = rb.length;
  if (na === 0 || nb === 0) return Infinity;
  for (let i = 0; i < na; i++) {
    for (let j = 0; j < nb; j++) {
      if (segmentsIntersect(ra[i], ra[(i + 1) % na], rb[j], rb[(j + 1) % nb])) return 0;
    }
  }
  // No edges meet, so the minimum is reached at a vertex of one polygon.
  let best = Infinity;
  for (const p of ra) best = Math.min(best, distanceToBoundary(p, rb));
  for (const p of rb) best = Math.min(best, distanceToBoundary(p, ra));
  return best;
}

// Climbable zone: 0.9 m outside the fence line, 0.3 m inside it. The tiny epsilon absorbs
// floating-point error when a distance lands exactly on a threshold.
const CLIMB_OUTSIDE_M = 0.9;
const CLIMB_INSIDE_M = 0.3;
const CLIMB_EPS = 1e-9;

function withinBand(distance: number, inside: boolean): boolean {
  return distance <= (inside ? CLIMB_INSIDE_M : CLIMB_OUTSIDE_M) + CLIMB_EPS;
}

/** Plant placement position: 0.9 m outside the fence line, 0.3 m inside it. */
export function pointInClimbableZone(p: Point, fence: Point[]): boolean {
  const ring = openRing(fence);
  const inside = pointInPolygon(p, ring) !== 'outside';
  return withinBand(distanceToBoundary(p, ring), inside);
}

/** Structure: minimum edge-to-edge distance to the fence line, plus inside or outside. */
export function structureInClimbableZone(poly: Point[], fence: Point[]): boolean {
  if (crosses(poly, fence)) return true;
  const d = edgeToEdgeDistance(poly, fence);
  const f = openRing(fence);
  const p = openRing(poly);
  // Fence line passes through the structure's interior when the structure surrounds it.
  if (p.length >= 3 && f.length >= 3 && containedIn(f, p)) return true;
  const inside = p.length >= 3 && containedIn(p, f);
  return withinBand(d, inside);
}

/** Tree: distanceToBoundary(centre) minus spread / 2, with the same bounds. */
export function treeInClimbableZone(position: Point, spread: number, fence: Point[]): boolean {
  const ring = openRing(fence);
  const inside = pointInPolygon(position, ring) !== 'outside';
  return withinBand(distanceToBoundary(position, ring) - spread / 2, inside);
}

/**
 * How far a circle sticks out of a polygon, in metres (unrounded). 0 when the circle lies
 * inside or on the boundary. Centre inside: radius minus distance to the nearest edge.
 * Centre outside: distance to the nearest edge plus radius.
 */
export function circleOvershoot(center: Point, radius: number, polygon: Point[]): number {
  const ring = openRing(polygon);
  const n = ring.length;
  if (n < 2) return radius;
  let nearest = Infinity;
  for (let i = 0; i < n; i++) {
    nearest = Math.min(nearest, pointSegmentDistance(center, ring[i], ring[(i + 1) % n]));
  }
  const where = pointInPolygon(center, ring);
  const over = where === 'outside' ? nearest + radius : radius - nearest;
  return over > EPS ? over : 0;
}
