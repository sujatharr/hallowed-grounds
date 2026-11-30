/**
 * Feature: designer-polish
 * **Validates: Requirements 3.1, 3.2, 3.3**
 */
import { describe, expect, it } from 'vitest';
import { arrangeBed } from './arrangeBed.js';
import { MAX_RECOMMENDED, NATURAL_FILL, polygonArea, recommendedCount } from './plantFit.js';
import type { Design, Point } from './types.js';

const rect = (w: number, d: number): Point[] => [
  [0, 0],
  [w, 0],
  [w, d],
  [0, d],
];
const SOUTH: Point = [0, -1];

function fits(polygon: Point[], spread: number, count: number): boolean {
  const design: Design = {
    id: 'd',
    name: 'd',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: polygon,
    structures: [],
    beds: [{ id: 'bed', name: 'bed', polygon, surface: 'mulch' }],
    plantPlacements: Array.from({ length: count }, (_, i) => ({
      id: `p${i}`,
      plantId: 'x',
      bedId: 'bed',
      position: [0, 0] as Point,
      spread,
    })),
  };
  return arrangeBed(design, 'bed', { x: 1 }, SOUTH, false).ok;
}

describe('recommendedCount', () => {
  it('is 1 for a bed that holds one plant and no more', () => {
    expect(recommendedCount(rect(2, 2), 1.8, SOUTH)).toBe(1);
  });

  it('is a positive whole number that never exceeds the cap or the natural-fill area bound', () => {
    for (const [w, d, spread] of [[6, 4, 1.2], [3, 2, 0.4], [10, 1, 0.6], [5, 5, 2]] as const) {
      const n = recommendedCount(rect(w, d), spread, SOUTH);
      expect(Number.isInteger(n)).toBe(true);
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(MAX_RECOMMENDED);
      const plantArea = Math.PI * (spread / 2) ** 2;
      expect(n * plantArea).toBeLessThanOrEqual(NATURAL_FILL * polygonArea(rect(w, d)) + plantArea);
    }
  });

  it('always fits: arrangeBed accepts exactly that many plants', () => {
    for (const [w, d, spread] of [[6, 4, 1.2], [3, 2, 0.4], [10, 1, 0.6], [5, 5, 2], [4, 3, 0.9]] as const) {
      const n = recommendedCount(rect(w, d), spread, SOUTH);
      expect(fits(rect(w, d), spread, n), `${w}x${d} spread ${spread} count ${n}`).toBe(true);
    }
  });

  it('gives more plants to a larger bed', () => {
    expect(recommendedCount(rect(8, 6), 0.8, SOUTH)).toBeGreaterThan(recommendedCount(rect(2, 2), 0.8, SOUTH));
  });

  it('plants a 10 m2 bed of 1.2 m shrubs with more than the 3 plants seen in testing', () => {
    expect(recommendedCount(rect(5, 2), 1.2, SOUTH)).toBeGreaterThan(3);
  });

  it('is the same on every call (deterministic)', () => {
    expect(recommendedCount(rect(6, 4), 0.7, SOUTH)).toBe(recommendedCount(rect(6, 4), 0.7, SOUTH));
  });
});
