import type { Point } from '../types.js';

export interface Circle {
  center: Point;
  diameter: number;
}

/** Area of intersection of two circles divided by the area of the smaller circle (0..1). */
export function overlapFraction(a: Circle, b: Circle): number {
  const r1 = a.diameter / 2;
  const r2 = b.diameter / 2;
  const small = Math.min(r1, r2);
  const big = Math.max(r1, r2);
  if (!(small > 0)) return 0;
  const d = Math.hypot(a.center[0] - b.center[0], a.center[1] - b.center[1]);
  if (d >= r1 + r2) return 0;
  if (d <= big - small) return 1;
  const a1 = Math.acos(clamp((d * d + r1 * r1 - r2 * r2) / (2 * d * r1)));
  const a2 = Math.acos(clamp((d * d + r2 * r2 - r1 * r1) / (2 * d * r2)));
  const area =
    r1 * r1 * a1 +
    r2 * r2 * a2 -
    0.5 *
      Math.sqrt(
        Math.max(0, (-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2)),
      );
  return Math.min(1, Math.max(0, area / (Math.PI * small * small)));
}

function clamp(x: number): number {
  return Math.min(1, Math.max(-1, x));
}

function segDist(px: number, py: number, a: Point, b: Point): number {
  let x = a[0];
  let y = a[1];
  let dx = b[0] - x;
  let dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  dx = px - x;
  dy = py - y;
  return Math.hypot(dx, dy);
}

/** Signed distance from a point to the polygon boundary: positive inside, negative outside. */
function signedDistance(px: number, py: number, ring: Point[]): number {
  let inside = false;
  let min = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a[1] > py !== b[1] > py && px < ((b[0] - a[0]) * (py - a[1])) / (b[1] - a[1]) + a[0]) {
      inside = !inside;
    }
    min = Math.min(min, segDist(px, py, a, b));
  }
  return inside ? min : -min;
}

interface Cell {
  x: number;
  y: number;
  h: number;
  d: number;
  max: number;
}

function makeCell(x: number, y: number, h: number, ring: Point[]): Cell {
  const d = signedDistance(x, y, ring);
  return { x, y, h, d, max: d + h * Math.SQRT2 };
}

/**
 * Diameter of the largest circle that fits inside the polygon (pole of inaccessibility search).
 * Accurate to well within 0.01 m. Returns 0 for degenerate polygons.
 */
export function inscribedCircleDiameter(polygon: Point[]): number {
  let ring = polygon;
  if (ring.length > 1) {
    const f = ring[0];
    const l = ring[ring.length - 1];
    if (f[0] === l[0] && f[1] === l[1]) ring = ring.slice(0, -1);
  }
  if (ring.length < 3) return 0;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of ring) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const size = Math.min(maxX - minX, maxY - minY);
  if (!(size > 0)) return 0;

  const precision = 0.005;
  let h = size / 2;
  const queue: Cell[] = [];
  for (let x = minX; x < maxX; x += size) {
    for (let y = minY; y < maxY; y += size) {
      queue.push(makeCell(x + h, y + h, h, ring));
    }
  }
  let best = makeCell((minX + maxX) / 2, (minY + maxY) / 2, 0, ring);
  for (const c of queue) if (c.d > best.d) best = c;

  while (queue.length > 0) {
    let idx = 0;
    for (let i = 1; i < queue.length; i++) if (queue[i].max > queue[idx].max) idx = i;
    const cell = queue[idx];
    queue[idx] = queue[queue.length - 1];
    queue.pop();
    if (cell.d > best.d) best = cell;
    if (cell.max - best.d <= precision) continue;
    h = cell.h / 2;
    queue.push(
      makeCell(cell.x - h, cell.y - h, h, ring),
      makeCell(cell.x + h, cell.y - h, h, ring),
      makeCell(cell.x - h, cell.y + h, h, ring),
      makeCell(cell.x + h, cell.y + h, h, ring),
    );
  }
  return Math.max(0, best.d * 2);
}
