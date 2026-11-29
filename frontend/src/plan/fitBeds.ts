import type { Design, Point } from '../api/types';
import type { ScreenBox } from './zoomMaths';

/**
 * The union screen box of every bed and structure polygon, in base screen pixels (before zoom and pan).
 * Returns null when there are no polygon points.
 */
export function bedsAndStructuresBox(
  design: Pick<Design, 'beds' | 'structures'>,
  toScreen: (p: Point) => [number, number],
): ScreenBox | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const polygons = [...design.beds.map((b) => b.polygon), ...design.structures.map((s) => s.polygon)];
  for (const polygon of polygons) {
    for (const p of polygon) {
      const [x, y] = toScreen(p);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  if (minX === Infinity) return null;
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}
