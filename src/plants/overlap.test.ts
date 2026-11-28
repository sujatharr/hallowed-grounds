import { describe, expect, it } from 'vitest';
import { inscribedCircleDiameter, overlapFraction } from './overlap.js';

describe('overlapFraction', () => {
  it('is 0 for disjoint circles', () => {
    expect(overlapFraction({ center: [0, 0], diameter: 2 }, { center: [5, 0], diameter: 2 })).toBe(0);
  });

  it('is 0 for circles that only touch', () => {
    expect(overlapFraction({ center: [0, 0], diameter: 2 }, { center: [2, 0], diameter: 2 })).toBe(0);
  });

  it('is between 0 and 1 for partial overlap', () => {
    const f = overlapFraction({ center: [0, 0], diameter: 2 }, { center: [1, 0], diameter: 2 });
    // lens area for r=1, d=1: 2*acos(0.5) - sqrt(3)/2, divided by pi
    const expected = (2 * Math.acos(0.5) - Math.sqrt(3) / 2) / Math.PI;
    expect(f).toBeCloseTo(expected, 6);
  });

  it('is 1 when the smaller circle is fully contained', () => {
    expect(overlapFraction({ center: [0, 0], diameter: 10 }, { center: [1, 1], diameter: 2 })).toBe(1);
    expect(overlapFraction({ center: [1, 1], diameter: 2 }, { center: [0, 0], diameter: 10 })).toBe(1);
  });

  it('is 1 for identical circles', () => {
    expect(overlapFraction({ center: [3, 3], diameter: 4 }, { center: [3, 3], diameter: 4 })).toBe(1);
  });
});

describe('inscribedCircleDiameter', () => {
  it('returns the side for a square', () => {
    const sq: [number, number][] = [[0, 0], [4, 0], [4, 4], [0, 4]];
    expect(inscribedCircleDiameter(sq)).toBeCloseTo(4, 1);
  });

  it('returns the shorter side for a rectangle', () => {
    const rect: [number, number][] = [[0, 0], [10, 0], [10, 3], [0, 3]];
    expect(inscribedCircleDiameter(rect)).toBeCloseTo(3, 1);
  });

  it('handles an L-shape (4x4 with a 2x2 notch)', () => {
    const l: [number, number][] = [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]];
    // Largest circle touches both outer walls and the reflex corner (2,2): 8 - 4*sqrt(2)
    expect(inscribedCircleDiameter(l)).toBeCloseTo(8 - 4 * Math.SQRT2, 1);
  });

  it('returns 0 for a degenerate polygon', () => {
    expect(inscribedCircleDiameter([[0, 0], [1, 1]])).toBe(0);
  });
});
