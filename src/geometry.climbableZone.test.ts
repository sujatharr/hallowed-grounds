import { describe, expect, it } from 'vitest';
import {
  crosses,
  distanceToBoundary,
  edgeToEdgeDistance,
  pointInClimbableZone,
  structureInClimbableZone,
  treeInClimbableZone,
} from './geometry.js';
import type { Point } from './types.js';

// Requirements 12.8, 12.8a, 12.8b, 20.6.
// Fence line: a 10 x 10 square, counter-clockwise, corners (0,0) to (10,10).
const fence: Point[] = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
];
const box = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

describe('crosses', () => {
  it('is true when the interiors overlap but neither polygon contains the other', () => {
    expect(crosses(box(8, 4, 12, 6), fence)).toBe(true);
  });
  it('is false when inner is fully inside outer', () => {
    expect(crosses(box(2, 2, 4, 4), fence)).toBe(false);
  });
  it('is false when outer is fully inside inner', () => {
    expect(crosses(fence, box(-5, -5, 15, 15))).toBe(false);
  });
  it('is false when the polygons are disjoint', () => {
    expect(crosses(box(12, 2, 14, 4), fence)).toBe(false);
  });
});

describe('distanceToBoundary', () => {
  it('measures from an inside point to the nearest edge', () => {
    expect(distanceToBoundary([5, 3], fence)).toBeCloseTo(3, 9);
  });
  it('measures from an outside point to the nearest edge', () => {
    expect(distanceToBoundary([13, 5], fence)).toBeCloseTo(3, 9);
  });
  it('measures from an outside point to the nearest corner', () => {
    expect(distanceToBoundary([13, 14], fence)).toBeCloseTo(5, 9);
  });
  it('is 0 on the boundary', () => {
    expect(distanceToBoundary([10, 4], fence)).toBeCloseTo(0, 9);
  });
});

describe('edgeToEdgeDistance', () => {
  it('is the gap between two separated boxes', () => {
    expect(edgeToEdgeDistance(box(13, 2, 15, 4), fence)).toBeCloseTo(3, 9);
  });
  it('is 0 when edges touch', () => {
    expect(edgeToEdgeDistance(box(10, 2, 12, 4), fence)).toBeCloseTo(0, 9);
  });
  it('is 0 when edges cross', () => {
    expect(edgeToEdgeDistance(box(8, 4, 12, 6), fence)).toBeCloseTo(0, 9);
  });
  it('measures edges only for a nested polygon', () => {
    expect(edgeToEdgeDistance(box(2, 2, 4, 4), fence)).toBeCloseTo(2, 9);
  });
});

describe('pointInClimbableZone', () => {
  it('is true exactly 0.9 m outside the fence line', () => {
    expect(pointInClimbableZone([-0.9, 5], fence)).toBe(true);
  });
  it('is false just beyond 0.9 m outside', () => {
    expect(pointInClimbableZone([-0.91, 5], fence)).toBe(false);
  });
  it('is true exactly 0.3 m inside the fence line', () => {
    expect(pointInClimbableZone([0.3, 5], fence)).toBe(true);
  });
  it('is false just beyond 0.3 m inside', () => {
    expect(pointInClimbableZone([0.31, 5], fence)).toBe(false);
  });
  it('is true on the fence line and false far away', () => {
    expect(pointInClimbableZone([0, 5], fence)).toBe(true);
    expect(pointInClimbableZone([5, 5], fence)).toBe(false);
    expect(pointInClimbableZone([30, 30], fence)).toBe(false);
  });
});

describe('structureInClimbableZone', () => {
  it('is true when the nearest edge is exactly 0.9 m outside', () => {
    expect(structureInClimbableZone(box(-3, 4, -0.9, 6), fence)).toBe(true);
  });
  it('is false when the nearest edge is just beyond 0.9 m outside', () => {
    expect(structureInClimbableZone(box(-3, 4, -0.91, 6), fence)).toBe(false);
  });
  it('is true when the nearest edge is exactly 0.3 m inside', () => {
    expect(structureInClimbableZone(box(0.3, 4, 3, 6), fence)).toBe(true);
  });
  it('is false when the nearest edge is just beyond 0.3 m inside', () => {
    expect(structureInClimbableZone(box(0.31, 4, 3, 6), fence)).toBe(false);
  });
  it('is true when the structure straddles the fence line', () => {
    expect(structureInClimbableZone(box(8, 4, 12, 6), fence)).toBe(true);
  });
  it('is false for a structure well inside or well outside', () => {
    expect(structureInClimbableZone(box(4, 4, 6, 6), fence)).toBe(false);
    expect(structureInClimbableZone(box(20, 20, 22, 22), fence)).toBe(false);
  });

  // MUST NOT BE WEAKENED. A long thin diagonal shed whose long edge passes within 0.9 m of the
  // fence corner (10,10) while every shed corner is far (6 m or more) from the fence line.
  // A vertex-only check misses it; the edge-to-edge distance catches it.
  it('long thin shed: an edge within 0.9 m of the fence while all corners are farther is inside the zone', () => {
    const shed: Point[] = [
      [5, 16],
      [16, 5],
      [16.5, 5.5],
      [5.5, 16.5],
    ];
    for (const corner of shed) {
      expect(distanceToBoundary(corner, fence)).toBeGreaterThan(0.9);
    }
    expect(edgeToEdgeDistance(shed, fence)).toBeCloseTo(1 / Math.SQRT2, 6); // about 0.707 m
    expect(structureInClimbableZone(shed, fence)).toBe(true);
  });

  it('the same long thin shed moved to about 1.06 m from the fence is outside the zone', () => {
    const shed: Point[] = [
      [5, 16.5],
      [16.5, 5],
      [17, 5.5],
      [5.5, 17],
    ];
    expect(edgeToEdgeDistance(shed, fence)).toBeCloseTo(1.5 / Math.SQRT2, 6);
    expect(structureInClimbableZone(shed, fence)).toBe(false);
  });
});

describe('treeInClimbableZone', () => {
  it('is true when the canopy edge is exactly 0.9 m outside the fence line', () => {
    expect(treeInClimbableZone([-1.4, 5], 1, fence)).toBe(true);
  });
  it('is false when the canopy edge is just beyond 0.9 m outside', () => {
    expect(treeInClimbableZone([-1.41, 5], 1, fence)).toBe(false);
  });
  it('is true when the canopy edge is within 0.3 m inside', () => {
    expect(treeInClimbableZone([0.75, 5], 1, fence)).toBe(true);
  });
  it('is false when the canopy edge is beyond 0.3 m inside', () => {
    expect(treeInClimbableZone([0.85, 5], 1, fence)).toBe(false);
  });
  it('counts a wide canopy whose centre is far from the fence', () => {
    // Centre is 3 m out; spread 5 puts the canopy edge at 3 - 5/2 = 0.5 m, inside the 0.9 m band (req 12.8b).
    expect(treeInClimbableZone([-3, 5], 5, fence)).toBe(true);
    expect(treeInClimbableZone([-3, 5], 1, fence)).toBe(false);
  });
});
