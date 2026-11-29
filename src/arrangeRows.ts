import type { PlantPlacement, Point } from './types.js';

// Smallest gap accepted between neighbours and rows. Matches the margin used by the row search.
const MIN_GAP = 0.002;

/** Range of u covered by the polygon on the line v = v0, or null if the line misses it. */
function chordAt(ring: Point[], v0: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < ring.length; i++) {
    const [u1, v1] = ring[i];
    const [u2, v2] = ring[(i + 1) % ring.length];
    if (v1 === v0 && v2 === v0) {
      lo = Math.min(lo, u1, u2);
      hi = Math.max(hi, u1, u2);
    } else if ((v1 - v0) * (v2 - v0) <= 0 && v1 !== v2) {
      const u = u1 + ((v0 - v1) / (v2 - v1)) * (u2 - u1);
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
  }
  return lo <= hi ? [lo, hi] : null;
}

/**
 * Places each Row analytically: equal gaps between the south wall, the Rows and the north wall;
 * every plant of a Row on one centreline; equal gaps between neighbours and to both walls of the
 * Row's free chord. `rows[0]` is the southernmost Row, plants in each Row ordered along `rowDir`.
 * Returns page positions (not rounded), or null when the layout cannot be formed.
 */
export function layoutRows(
  rows: PlantPlacement[][],
  polygon: Point[],
  s: Point,
  rowDir: Point,
): Map<string, Point> | null {
  if (rows.length === 0) return null;
  const ring = polygon.map(
    (p): Point => [p[0] * rowDir[0] + p[1] * rowDir[1], p[0] * s[0] + p[1] * s[1]],
  );
  let vMin = Infinity;
  let vMax = -Infinity;
  for (const [, v] of ring) {
    vMin = Math.min(vMin, v);
    vMax = Math.max(vMax, v);
  }

  const depth = rows.map((row) => Math.max(...row.map((p) => p.spread)));
  const total = depth.reduce((a, b) => a + b, 0);
  const g = (vMax - vMin - total) / (rows.length + 1);
  if (!(g >= MIN_GAP)) return null;

  const out = new Map<string, Point>();
  let consumed = 0;
  for (let k = 0; k < rows.length; k++) {
    const d = depth[k];
    const vk = vMax - g * (k + 1) - consumed - d / 2;
    consumed += d;

    let a = -Infinity;
    let b = Infinity;
    for (const v of [vk - d / 2, vk, vk + d / 2]) {
      const chord = chordAt(ring, v);
      if (!chord) return null;
      a = Math.max(a, chord[0]);
      b = Math.min(b, chord[1]);
    }
    const widths = rows[k].reduce((sum, p) => sum + p.spread, 0);
    const h = (b - a - widths) / (rows[k].length + 1);
    if (!(h >= MIN_GAP)) return null;

    let u = a + h;
    for (const p of rows[k]) {
      const uc = u + p.spread / 2;
      out.set(p.id, [uc * rowDir[0] + vk * s[0], uc * rowDir[1] + vk * s[1]]);
      u += p.spread + h;
    }
  }
  return out;
}
