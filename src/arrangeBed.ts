import { layoutRows } from './arrangeRows.js';
import { circleOvershoot, EPS } from './geometry.js';
import { fitShortfallMessage } from './messages.js';
import type { Design, PlantPlacement, Point } from './types.js';

export type ArrangeBedResult =
  | { ok: true; design: Design }
  | {
      ok: false;
      kind: 'does_not_fit';
      message: string;
      /** How many of each plant id were asked for, and how many of each fit (the counts behind the message). */
      requested?: Record<string, number>;
      fits?: Record<string, number>;
    };

// Safety margins used while searching, so that rounding positions to the millimetre
// (at most ~0.71 mm of movement per circle) cannot break containment or spacing.
const CONTAIN_MARGIN = 0.001;
const SPACING_MARGIN = 0.002;
const MIN_STEP = 0.01;
const MAX_GRID_STEPS = 300;

interface Circle {
  u: number; // along the Row (perpendicular to the South_Vector)
  v: number; // Southness (dot product with the South_Vector)
  r: number;
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;

function polygonArea(ring: Point[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i];
    const [x2, y2] = ring[(i + 1) % ring.length];
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s / 2);
}

function noFit(
  bedName: string,
  requested: Record<string, number> = {},
  fits: Record<string, number> = {},
): ArrangeBedResult {
  return {
    ok: false,
    kind: 'does_not_fit',
    message: fitShortfallMessage(bedName, requested, fits),
    requested,
    fits,
  };
}

function countByPlant(plants: PlantPlacement[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const p of plants) counts[p.plantId] = (counts[p.plantId] ?? 0) + 1;
  return counts;
}

/**
 * Lays out the plants of one Bed in Rows perpendicular to `southVector` (a unit vector in page
 * coordinates), tallest plants on the south side. Pure and deterministic: the result depends only
 * on the Bed polygon, the plants' ids, spreads and heights, and the South_Vector, never on the
 * current positions, so applying it to its own result gives the same positions.
 */
export function arrangeBed(
  design: Design,
  bedId: string,
  heights: Record<string, number>,
  southVector: Point,
  explainShortfall = true,
): ArrangeBedResult {
  const bed = design.beds.find((b) => b.id === bedId);
  if (!bed) return noFit(bedId);

  const plants = design.plantPlacements.filter((p) => p.bedId === bedId);
  if (plants.length === 0) return { ok: true, design };

  const polygon = bed.polygon;
  if (
    polygon.length < 3 ||
    polygon.some((p) => !Number.isFinite(p[0]) || !Number.isFinite(p[1])) ||
    !(polygonArea(polygon) > EPS)
  ) {
    return noFit(bed.name, countByPlant(plants));
  }
  if (plants.some((p) => !Number.isFinite(p.spread) || !(p.spread > 0))) {
    return noFit(bed.name, countByPlant(plants));
  }

  const sx = southVector[0];
  const sy = southVector[1];
  const len = Math.hypot(sx, sy);
  if (!Number.isFinite(len) || len === 0) return noFit(bed.name, countByPlant(plants));
  const s: Point = [sx / len, sy / len];
  const rowDir: Point = [-s[1], s[0]];

  const height = (p: PlantPlacement): number => {
    const h = heights[p.plantId];
    return typeof h === 'number' && Number.isFinite(h) ? h : 0;
  };
  const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
  const sorted = [...plants].sort(
    (a, b) => height(b) - height(a) || cmp(a.plantId, b.plantId) || cmp(a.id, b.id),
  );

  let uMin = Infinity;
  let uMax = -Infinity;
  let vMin = Infinity;
  let vMax = -Infinity;
  for (const [x, y] of polygon) {
    const u = x * rowDir[0] + y * rowDir[1];
    const v = x * s[0] + y * s[1];
    uMin = Math.min(uMin, u);
    uMax = Math.max(uMax, u);
    vMin = Math.min(vMin, v);
    vMax = Math.max(vMax, v);
  }
  const step = Math.max(MIN_STEP, Math.max(uMax - uMin, vMax - vMin) / MAX_GRID_STEPS);

  const toPage = (u: number, v: number): Point => [
    u * rowDir[0] + v * s[0],
    u * rowDir[1] + v * s[1],
  ];

  // Phase 1: the greedy search. It decides which plants share a Row. With `strict` a new Row
  // starts clear of the whole previous Row, so Rows are straight; without it a plant may slot
  // between two plants of the previous Row (staggered), which fits more beds.
  const search = (
    strict: boolean,
  ): { result: Map<string, Point>; rows: PlantPlacement[][] } | null => {
  const placed: Circle[] = [];

  const canPlace = (u: number, v: number, r: number): boolean => {
    if (circleOvershoot(toPage(u, v), r + CONTAIN_MARGIN, polygon) > 0) return false;
    for (const c of placed) {
      if (Math.hypot(c.u - u, c.v - v) < c.r + r + SPACING_MARGIN) return false;
    }
    return true;
  };

  // Rows[0] is the southernmost Row; each plant is appended to the current Row or opens a new one.
  let rowV = Infinity; // Southness of the current Row
  let rowR = 0; // largest radius in the current Row
  let last = null as Circle | null; // last circle placed in the current Row
  const result = new Map<string, Point>();
  const rows: PlantPlacement[][] = []; // rows[0] is the southernmost Row

  for (const plant of sorted) {
    const r = plant.spread / 2;
    let spot: Circle | null = null;

    if (last) {
      // Try to continue the current Row, to the right of the previous plant.
      const uStart: number = last.u + last.r + r + SPACING_MARGIN;
      for (let u: number = uStart; u <= uMax; u += step) {
        if (canPlace(u, rowV, r)) {
          spot = { u, v: rowV, r };
          break;
        }
      }
    }

    const continuesRow = spot !== null;
    if (!spot) {
      // Open a new Row strictly south of the current one (north of it for the first Row).
      const vStart: number = !last
        ? vMax
        : strict
          ? rowV - (rowR + r + SPACING_MARGIN)
          : rowV - step;
      find: for (let v: number = vStart; v >= vMin; v -= step) {
        for (let u = uMin; u <= uMax; u += step) {
          if (canPlace(u, v, r)) {
            spot = { u, v, r };
            rowV = v;
            rowR = 0;
            break find;
          }
        }
      }
    }

    if (!spot) return null;
    rowR = Math.max(rowR, r);
    if (continuesRow) rows[rows.length - 1].push(plant);
    else rows.push([plant]);
    placed.push(spot);
    last = spot;
    result.set(plant.id, [round3(toPage(spot.u, spot.v)[0]), round3(toPage(spot.u, spot.v)[1])]);
  }
  return { result, rows };
  };


  // Re-check the invariants on the rounded positions, without the search margins.
  const radius = new Map(plants.map((p) => [p.id, p.spread / 2]));
  const valid = (positions: Map<string, Point>): boolean => {
    const ids = [...positions.keys()];
    for (let i = 0; i < ids.length; i++) {
      const pi = positions.get(ids[i])!;
      const ri = radius.get(ids[i])!;
      if (circleOvershoot(pi, ri, polygon) > 0) return false;
      for (let j = i + 1; j < ids.length; j++) {
        const pj = positions.get(ids[j])!;
        const rj = radius.get(ids[j])!;
        if (Math.hypot(pi[0] - pj[0], pi[1] - pj[1]) < ri + rj - EPS) return false;
      }
    }
    return true;
  };
  // Straight Rows first; the staggered search only if that does not fit or fails the re-check.
  let found = search(true);
  if (!found || !valid(found.result)) found = search(false);
  if (!found || !valid(found.result)) {
    if (!explainShortfall) return noFit(bed.name);
    // Find the largest leading run of the sorted plants that does fit, and count it per plant.
    let fits: Record<string, number> = {};
    for (let k = sorted.length - 1; k >= 1; k--) {
      const keep = new Set(sorted.slice(0, k).map((p) => p.id));
      const trial = arrangeBed(
        { ...design, plantPlacements: plants.filter((p) => keep.has(p.id)) },
        bedId,
        heights,
        southVector,
        false,
      );
      if (trial.ok) {
        fits = countByPlant(sorted.slice(0, k));
        break;
      }
    }
    return noFit(bed.name, countByPlant(plants), fits);
  }
  const { result, rows } = found;

  // Phase 2 and 3: centre and space the Rows. Fall back to the packed positions if that fails.
  let final = result;
  const tidy = layoutRows(rows, polygon, s, rowDir);
  if (tidy) {
    const rounded = new Map<string, Point>();
    for (const [id, p] of tidy) rounded.set(id, [round3(p[0]), round3(p[1])]);
    if (valid(rounded)) final = rounded;
  }

  return {
    ok: true,
    design: {
      ...design,
      plantPlacements: design.plantPlacements.map((p) => {
        const position = p.bedId === bedId ? final.get(p.id) : undefined;
        return position ? { ...p, position } : p;
      }),
    },
  };
}
