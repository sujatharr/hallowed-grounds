// Pure: where a bed's label goes. No React, no DOM.
import type { Point } from '../api/types';

/**
 * The polygon vertex nearest the top-left corner of the bounding box, as the page shows it.
 * Plan coordinates have y up, so the page top is the largest y. Returns null for fewer than 3 points.
 */
export function bedLabelAnchor(polygon: Point[]): Point | null {
  if (polygon.length < 3) return null;
  let minX = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of polygon) {
    if (x < minX) minX = x;
    if (y > maxY) maxY = y;
  }
  let best = polygon[0];
  let bestScore = Infinity;
  for (const p of polygon) {
    const score = p[0] - minX + (maxY - p[1]);
    if (score < bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return [best[0], best[1]];
}
