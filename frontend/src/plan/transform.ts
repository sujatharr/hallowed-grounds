import type { Point } from '../api/types';

/** Lot extent in metres. (minX, minY) is the lot's bottom-left corner. */
export interface BoundingBox {
  minX: number;
  minY: number;
  width: number;
  height: number;
}

/** Panel size in pixels. */
export interface PanelSize {
  width: number;
  height: number;
}

export interface PlanTransformResult {
  /** Pixels per metre, the same for both axes. */
  scale: number;
  toScreen: (p: Point) => [number, number];
  /** Inverse of toScreen. */
  toPlan: (p: [number, number]) => Point;
}

export type PlanTransformOutcome =
  | { ok: true; value: PlanTransformResult }
  | { ok: false; error: string };

/** Axis-aligned bounds of a list of points, or null when the list is empty. */
export function boundingBox(points: readonly Point[]): BoundingBox | null {
  if (points.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  }
  return { minX, minY, width: maxX - minX, height: maxY - minY };
}

/**
 * The Plan_View transform for a design. The fit uses only the lot boundary:
 * beds, structures, plant placements and marks never change the scale or offset.
 */
export function planTransformForLot(
  design: { lotBoundary: readonly Point[] },
  panel: PanelSize,
  margin: number,
): PlanTransformOutcome {
  const box = boundingBox(design.lotBoundary);
  if (!box) return { ok: false, error: 'The lot boundary has no points.' };
  return createPlanTransform(box, panel, margin);
}

/**
 * Composes a Viewport on top of the base transform. The base scale stays the
 * single source; the result's scale is `base.scale * viewport.zoom` (pixels per
 * metre). Screen y is still down, plan y is still up.
 */
export function withViewport(
  base: PlanTransformResult,
  viewport: { zoom: number; panX: number; panY: number },
): PlanTransformResult {
  const { zoom, panX, panY } = viewport;
  return {
    scale: base.scale * zoom,
    toScreen: (p) => {
      const [x, y] = base.toScreen(p);
      return [x * zoom + panX, y * zoom + panY];
    },
    toPlan: (p) => base.toPlan([(p[0] - panX) / zoom, (p[1] - panY) / zoom]),
  };
}

function isPositiveFinite(n: number): boolean {
  return typeof n === 'number' && Number.isFinite(n) && n > 0;
}

/**
 * Builds the plan (metres, y up) to screen (pixels, y down) transform.
 * Uses one scale for both axes, centres the fitted lot in the panel, and
 * flips y. Never throws; invalid geometry returns { ok: false, error }.
 */
export function createPlanTransform(
  box: BoundingBox,
  panel: PanelSize,
  margin: number,
): PlanTransformOutcome {
  if (!box || !panel) {
    return { ok: false, error: 'The lot or panel size is missing.' };
  }
  if (!isPositiveFinite(box.width) || !isPositiveFinite(box.height)) {
    return { ok: false, error: 'The lot size must be a finite number greater than zero.' };
  }
  if (!Number.isFinite(box.minX) || !Number.isFinite(box.minY)) {
    return { ok: false, error: 'The lot position must be a finite number.' };
  }
  if (typeof margin !== 'number' || !Number.isFinite(margin) || margin < 0) {
    return { ok: false, error: 'The margin must be a finite number, zero or greater.' };
  }
  const availW = panel.width - 2 * margin;
  const availH = panel.height - 2 * margin;
  if (!isPositiveFinite(availW) || !isPositiveFinite(availH)) {
    return { ok: false, error: 'The panel is too small to draw the plan.' };
  }

  const scale = Math.min(availW / box.width, availH / box.height);
  if (!isPositiveFinite(scale)) {
    return { ok: false, error: 'The plan scale could not be computed.' };
  }

  const offsetX = (panel.width - scale * box.width) / 2;
  const offsetY = (panel.height - scale * box.height) / 2;
  const top = box.minY + box.height;

  const toScreen = (p: Point): [number, number] => [
    offsetX + (p[0] - box.minX) * scale,
    offsetY + (top - p[1]) * scale,
  ];
  const toPlan = (p: [number, number]): Point => [
    box.minX + (p[0] - offsetX) / scale,
    top - (p[1] - offsetY) / scale,
  ];

  return { ok: true, value: { scale, toScreen, toPlan } };
}
