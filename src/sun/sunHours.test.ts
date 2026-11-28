import { describe, expect, it } from 'vitest';
import type { Design, Point } from '../types.js';
import { bedSunHours, samplePoints, TRANSMISSION } from './sunHours.js';

const square = (x: number, y: number, s: number): Point[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const dec = { year: 2025, month: 11, day: 21 };

const design = (structures: Design['structures'] = []): Design => ({
  id: 'd', name: 'd', postcode: '4000', northAngle: 0,
  lotBoundary: square(0, 0, 100), structures, beds: [], plantPlacements: [],
});

describe('TRANSMISSION', () => {
  it('has the specified values', () => {
    expect(TRANSMISSION).toEqual({ shade_house: 0.5, netted_enclosure: 0.9, glasshouse: 1.0 });
  });
});

describe('samplePoints', () => {
  it('includes vertices and an interior grid within 0.5 m spacing', () => {
    const pts = samplePoints(square(0, 0, 2));
    expect(pts).toContainEqual([0, 0]);
    expect(pts.length).toBe(4 + 16);
  });
  it('uses the centroid when the grid is empty', () => {
    const tri: Point[] = [[0, 0], [1, 0], [0, 0.001]];
    const pts = samplePoints(tri);
    expect(pts.length).toBeGreaterThanOrEqual(4);
  });
});

describe('bedSunHours', () => {
  it('is in 0..24 and positive in open sun', () => {
    const h = bedSunHours(square(50, 50, 2), undefined, design(), dec);
    expect(h).toBeGreaterThan(8);
    expect(h).toBeLessThanOrEqual(24);
  });
  it('applies the enclosure transmission', () => {
    const open = bedSunHours(square(50, 50, 2), undefined, design(), dec);
    const d = design([{ id: 's1', name: 's', type: 'shade_house', polygon: square(49, 49, 4), height: 2.5 }]);
    expect(bedSunHours(square(50, 50, 2), 's1', d, dec)).toBeCloseTo(open * 0.5, 6);
  });
  it('reduces hours when a tall house shades the bed', () => {
    const open = bedSunHours(square(50, 50, 2), undefined, design(), dec);
    const d = design([{ id: 'h', name: 'h', type: 'house', polygon: square(45, 46, 4), height: 10 }]);
    expect(bedSunHours(square(50, 50, 2), undefined, d, dec)).toBeLessThan(open);
  });
});
