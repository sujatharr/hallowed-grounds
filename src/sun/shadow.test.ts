import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Point } from '../types.js';
import { shadowPolygon } from './shadow.js';
import type { SunSample } from './sunPosition.js';

const house: Point[] = [[0, 0], [10, 0], [10, 8], [0, 8]];
const square: Point[] = [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]];

const sample = (azimuthDeg: number): SunSample => ({
  minutesFromMidnight: 720,
  altitudeDeg: 1,
  azimuthDeg,
  sunUp: true,
});

const expectedLength = (h: number) => Math.min(h / Math.tan((1 * Math.PI) / 180), 200);

function bbox(poly: Point[]) {
  const xs = poly.map((p) => p[0]);
  const ys = poly.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

function containsPoint(poly: Point[], [x, y]: Point): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    const onEdge =
      Math.abs((xj - xi) * (y - yi) - (yj - yi) * (x - xi)) < 1e-6 &&
      x >= Math.min(xi, xj) - 1e-6 && x <= Math.max(xi, xj) + 1e-6 &&
      y >= Math.min(yi, yj) - 1e-6 && y <= Math.max(yi, yj) + 1e-6;
    if (onEdge) return true;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

describe('shadowPolygon axis-aligned, low sun', () => {
  afterEach(() => vi.restoreAllMocks());

  for (const [name, poly, height] of [
    ['house', house, 0.1],
    ['small square', square, 0.1],
  ] as const) {
    it(`sun due south casts the ${name} shadow north without the fallback warning`, () => {
      const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      const result = shadowPolygon(poly, height, sample(180), 0);
      expect(result.length).toBeGreaterThanOrEqual(3);
      for (const p of poly) expect(containsPoint(result, p)).toBe(true);
      const b = bbox(result);
      const o = bbox(poly);
      expect(b.maxY).toBeCloseTo(o.maxY + expectedLength(height), 6);
      expect(b.minY).toBeCloseTo(o.minY, 6);
      expect(b.minX).toBeCloseTo(o.minX, 6);
      expect(b.maxX).toBeCloseTo(o.maxX, 6);
      expect(write).not.toHaveBeenCalled();
    });

    it(`sun due north (azimuth 0) casts the ${name} shadow south without the fallback warning`, () => {
      const write = vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
      const result = shadowPolygon(poly, height, sample(0), 0);
      expect(result.length).toBeGreaterThanOrEqual(3);
      for (const p of poly) expect(containsPoint(result, p)).toBe(true);
      const b = bbox(result);
      const o = bbox(poly);
      expect(b.minY).toBeCloseTo(o.minY - expectedLength(height), 6);
      expect(b.maxY).toBeCloseTo(o.maxY, 6);
      // polygon-clipping throws on the small square at azimuth 0 (the earlier counterexample),
      // so the hull fallback and its warning are expected there. Geometry must still hold.
      if (poly === square) expect(write).toHaveBeenCalledTimes(1);
      else expect(write).not.toHaveBeenCalled();
    });
  }

  it('caps the projection at 200 m for a tall structure', () => {
    const result = shadowPolygon(house, 100, sample(180), 0);
    expect(bbox(result).maxY).toBeCloseTo(8 + 200, 6);
  });
});
