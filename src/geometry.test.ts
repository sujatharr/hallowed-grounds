import { describe, expect, it } from 'vitest';
import { containedIn, maxOvershoot, sharesInterior } from './geometry.js';
import type { Point } from './types.js';

// 20 x 15 lot, counter-clockwise: edge 0 bottom, 1 right, 2 top, 3 left.
const lot: Point[] = [
  [0, 0],
  [20, 0],
  [20, 15],
  [0, 15],
];
const box = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

describe('maxOvershoot', () => {
  it('reports a single overshooting edge (20x15 lot, 1.25 m over edge 2)', () => {
    expect(maxOvershoot(box(5, 10, 10, 16.25), lot)).toEqual({ edgeIndex: 2, distance: 1.25 });
  });

  it('picks the edge with the greatest overshoot when two edges are crossed', () => {
    // 2 m past the right edge (1), 1 m past the top edge (2)
    expect(maxOvershoot(box(15, 10, 22, 16), lot)).toEqual({ edgeIndex: 1, distance: 2 });
    // 1 m past the right edge (1), 3 m past the top edge (2)
    expect(maxOvershoot(box(15, 10, 21, 18), lot)).toEqual({ edgeIndex: 2, distance: 3 });
  });

  it('breaks ties toward the lowest edge index', () => {
    const bed: Point[] = [
      [10, 10],
      [19, 10],
      [21, 16],
    ];
    expect(maxOvershoot(bed, lot)).toEqual({ edgeIndex: 1, distance: 1 });
  });

  it('rounds the distance to 2 decimals', () => {
    expect(maxOvershoot(box(5, 10, 10, 16.236), lot).distance).toBe(1.24);
    expect(maxOvershoot(box(5, 10, 10, 16.234), lot).distance).toBe(1.23);
  });

  it('gives the same result for a clockwise-stored lot (indices follow stored order)', () => {
    // Clockwise: edge 0 left, 1 top, 2 right, 3 bottom.
    const cw: Point[] = [
      [0, 0],
      [0, 15],
      [20, 15],
      [20, 0],
    ];
    expect(maxOvershoot(box(5, 10, 10, 16.25), cw)).toEqual({ edgeIndex: 1, distance: 1.25 });
  });

  it('accepts closed rings', () => {
    const closed: Point[] = [...lot, lot[0]];
    expect(maxOvershoot(box(5, 10, 10, 16.25), closed)).toEqual({ edgeIndex: 2, distance: 1.25 });
  });

  it('ignores inside vertices lying beyond a reflex edge line of a non-convex lot', () => {
    // L-shaped lot; edge 2 (10,5)->(5,5) has its line at y = 5.
    const l: Point[] = [
      [0, 0],
      [10, 0],
      [10, 5],
      [5, 5],
      [5, 10],
      [0, 10],
    ];
    // (2,8) is inside the lot but 3 m past the line of edge 2; only (-1,3) is outside.
    const bed: Point[] = [
      [-1, 3],
      [2, 8],
      [2, 3],
    ];
    expect(maxOvershoot(bed, l)).toEqual({ edgeIndex: 5, distance: 1 });
  });

  it('falls back to the nearest edge when no vertex is outside', () => {
    const l: Point[] = [
      [0, 0],
      [10, 0],
      [10, 5],
      [5, 5],
      [5, 10],
      [0, 10],
    ];
    // Both vertices (9,4) and (4,9) are inside, but the triangle covers part of the notch.
    const bed: Point[] = [
      [1, 1],
      [9, 4],
      [4, 9],
    ];
    expect(containedIn(bed, l)).toBe(false);
    const r = maxOvershoot(bed, l);
    expect([2, 3]).toContain(r.edgeIndex);
    expect(Number.isFinite(r.distance)).toBe(true);
    expect(r.distance).toBeGreaterThanOrEqual(0);
  });
});

describe('containedIn / sharesInterior', () => {
  it('accepts a bed inside the lot and rejects one outside', () => {
    expect(containedIn(box(2, 2, 5, 5), lot)).toBe(true);
    expect(containedIn(box(5, 10, 10, 16.25), lot)).toBe(false);
  });

  it('accepts a bed that only touches the lot boundary', () => {
    expect(containedIn(box(0, 0, 5, 5), lot)).toBe(true);
    expect(containedIn(lot, lot)).toBe(true);
  });

  it('treats a bed that only touches a structure as not sharing interior', () => {
    const structure = box(5, 5, 10, 10);
    expect(sharesInterior(box(10, 5, 14, 10), structure)).toBe(false); // shared edge
    expect(sharesInterior(box(10, 10, 14, 14), structure)).toBe(false); // shared corner
    expect(sharesInterior(box(8, 8, 14, 14), structure)).toBe(true);
  });

  it('rejects zero-area polygons', () => {
    const flat: Point[] = [
      [1, 1],
      [2, 1],
      [3, 1],
    ];
    expect(containedIn(flat, lot)).toBe(false);
  });
});
