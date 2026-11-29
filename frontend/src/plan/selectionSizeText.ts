import type { Point } from '../api/types';

const TOLERANCE = 1e-6;

/** One decimal place, with a trailing ".0" dropped. */
function fmt(n: number): string {
  const rounded = Math.round(n * 10) / 10;
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function isAxisAlignedRectangle(points: readonly Point[], minX: number, maxX: number, minY: number, maxY: number): boolean {
  // Drop a repeated closing vertex.
  const pts =
    points.length > 1 &&
    points[0][0] === points[points.length - 1][0] &&
    points[0][1] === points[points.length - 1][1]
      ? points.slice(0, -1)
      : points;
  if (pts.length < 3 || pts.length > 4) return false;
  const atX = (x: number) => Math.abs(x - minX) <= TOLERANCE || Math.abs(x - maxX) <= TOLERANCE;
  const atY = (y: number) => Math.abs(y - minY) <= TOLERANCE || Math.abs(y - maxY) <= TOLERANCE;
  if (!pts.every(([x, y]) => atX(x) && atY(y))) return false;
  // Every bounding box corner must be present (rules out a triangle) and the shape must fill the box.
  const corners: Point[] = [
    [minX, minY],
    [maxX, minY],
    [maxX, maxY],
    [minX, maxY],
  ];
  const hasAll = corners.every(([cx, cy]) =>
    pts.some(([x, y]) => Math.abs(x - cx) <= TOLERANCE && Math.abs(y - cy) <= TOLERANCE),
  );
  if (!hasAll) return false;
  let twice = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    twice += x1 * y2 - x2 * y1;
  }
  const area = Math.abs(twice) / 2;
  const boxArea = (maxX - minX) * (maxY - minY);
  return Math.abs(area - boxArea) <= TOLERANCE * Math.max(1, boxArea);
}

/** "W × D m (area m²)" from the bounding box, with an "about " prefix when the shape is not a rectangle. */
export function sizeText(polygon: readonly Point[]): string {
  if (polygon.length === 0) return '0 × 0 m (0 m²)';
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of polygon) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const w = maxX - minX;
  const d = maxY - minY;
  const text = `${fmt(w)} × ${fmt(d)} m (${fmt(w * d)} m²)`;
  return isAxisAlignedRectangle(polygon, minX, maxX, minY, maxY) ? text : `about ${text}`;
}

/** Spread in metres for a plant placement. */
export function plantSizeText(spreadMetres: number): string {
  return `${fmt(spreadMetres)} m spread`;
}
