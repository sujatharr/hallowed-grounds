import type { Design, Point } from '../api/types';

export type SelectionTarget = { kind: 'plant' | 'bed' | 'structure'; id: string };

const EDGE_TOLERANCE = 1e-9;

function onSegment(p: Point, a: Point, b: Point): boolean {
  const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (Math.abs(cross) > EDGE_TOLERANCE * Math.max(1, len)) return false;
  return (
    p[0] >= Math.min(a[0], b[0]) - EDGE_TOLERANCE &&
    p[0] <= Math.max(a[0], b[0]) + EDGE_TOLERANCE &&
    p[1] >= Math.min(a[1], b[1]) - EDGE_TOLERANCE &&
    p[1] <= Math.max(a[1], b[1]) + EDGE_TOLERANCE
  );
}

/** Point in polygon (ray casting). Points on the boundary count as inside. */
function pointInPolygon(point: Point, polygon: readonly Point[]): boolean {
  const n = polygon.length;
  if (n < 3) return false;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (onSegment(point, a, b)) return true;
    if (a[1] > point[1] !== b[1] > point[1]) {
      const xCross = ((b[0] - a[0]) * (point[1] - a[1])) / (b[1] - a[1]) + a[0];
      if (point[0] < xCross) inside = !inside;
    }
  }
  return inside;
}

/**
 * Topmost item at a plan point (metres), in order plant, bed, structure, or null.
 * Within one kind the item later in the design's list wins, as it is drawn on top.
 */
export function hitTest(design: Design, planPoint: Point): SelectionTarget | null {
  for (let i = design.plantPlacements.length - 1; i >= 0; i--) {
    const p = design.plantPlacements[i];
    const radius = p.spread / 2;
    if (Math.hypot(planPoint[0] - p.position[0], planPoint[1] - p.position[1]) <= radius) {
      return { kind: 'plant', id: p.id };
    }
  }
  for (let i = design.beds.length - 1; i >= 0; i--) {
    if (pointInPolygon(planPoint, design.beds[i].polygon)) return { kind: 'bed', id: design.beds[i].id };
  }
  for (let i = design.structures.length - 1; i >= 0; i--) {
    if (pointInPolygon(planPoint, design.structures[i].polygon)) {
      return { kind: 'structure', id: design.structures[i].id };
    }
  }
  return null;
}

/** True when `current` names an item that still exists in the design. False for null and for a removed item. */
export function selectionStillValid(design: Design, current: SelectionTarget | null): boolean {
  if (current === null) return false;
  switch (current.kind) {
    case 'plant':
      return design.plantPlacements.some((p) => p.id === current.id);
    case 'bed':
      return design.beds.some((b) => b.id === current.id);
    case 'structure':
      return design.structures.some((s) => s.id === current.id);
    default:
      return false;
  }
}
