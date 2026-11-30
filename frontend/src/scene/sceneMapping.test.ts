import { describe, expect, it } from 'vitest';
import type { Point } from '../api/types';
import {
  boundingBoxCentre,
  heightToSceneY,
  pageAngleToSceneDirection,
  planToScene,
  sceneToPlan,
} from './sceneMapping';
import { SURFACE_LIFTS } from './surfaceLifts';

const LOT: Point[] = [
  [0, 0],
  [10, 0],
  [10, 20],
  [0, 20],
];

describe('boundingBoxCentre', () => {
  it('returns the centre of the bounding box of the points', () => {
    expect(boundingBoxCentre(LOT)).toEqual({ centreX: 5, centreY: 10 });
  });

  it('uses the bounding box, not the average of the points', () => {
    const l: Point[] = [
      [0, 0],
      [8, 0],
      [8, 2],
      [2, 2],
      [2, 6],
      [0, 6],
    ];
    expect(boundingBoxCentre(l)).toEqual({ centreX: 4, centreY: 3 });
  });
});

describe('planToScene', () => {
  const origin = boundingBoxCentre(LOT);

  it('maps the lot centre to the scene origin', () => {
    const p = planToScene([5, 10], origin);
    expect(p.x).toBeCloseTo(0);
    expect(Math.abs(p.z)).toBeCloseTo(0);
  });

  it('maps x - centreX and -(y - centreY)', () => {
    expect(planToScene([8, 14], origin)).toEqual({ x: 3, z: -4 });
    expect(planToScene([1, 2], origin)).toEqual({ x: -4, z: 8 });
  });

  it('puts a house at the top of the page at the far side of the scene (negative z)', () => {
    // House near the top of the page: y = 18 on a lot 0..20.
    const house = planToScene([5, 18], origin);
    // A point at the bottom of the page (where the default camera sits).
    const bottom = planToScene([5, 2], origin);
    expect(house.z).toBe(-8);
    expect(bottom.z).toBe(8);
    expect(house.z).toBeLessThan(bottom.z);
  });

  it('keeps left and right: larger plan x gives larger scene x', () => {
    expect(planToScene([9, 10], origin).x).toBeGreaterThan(planToScene([1, 10], origin).x);
  });
});

describe('sceneToPlan', () => {
  it('inverts planToScene on a worked example', () => {
    const origin = boundingBoxCentre(LOT);
    expect(sceneToPlan({ x: 3, z: -4 }, origin)).toEqual([8, 14]);
    expect(sceneToPlan(planToScene([1, 2], origin), origin)).toEqual([1, 2]);
  });
});

describe('heightToSceneY', () => {
  it('passes metres through with no offset or scaling', () => {
    expect(heightToSceneY(0)).toBe(0);
    expect(heightToSceneY(2.4)).toBe(2.4);
  });
});

describe('pageAngleToSceneDirection', () => {
  it('0 degrees is up the page: -z in the scene', () => {
    const d = pageAngleToSceneDirection(0);
    expect(d.x).toBeCloseTo(0);
    expect(d.z).toBeCloseTo(-1);
  });

  it('90 degrees is the right of the page: +x', () => {
    const d = pageAngleToSceneDirection(90);
    expect(d.x).toBeCloseTo(1);
    expect(d.z).toBeCloseTo(0);
  });

  it('180 degrees is the bottom of the page: +z', () => {
    const d = pageAngleToSceneDirection(180);
    expect(d.x).toBeCloseTo(0);
    expect(d.z).toBeCloseTo(1);
  });

  it('270 degrees is the left of the page: -x', () => {
    const d = pageAngleToSceneDirection(270);
    expect(d.x).toBeCloseTo(-1);
    expect(d.z).toBeCloseTo(0);
  });

  it('agrees with planToScene for the same direction', () => {
    const origin = { centreX: 0, centreY: 0 };
    // 45 degrees: plan direction (sin45, cos45).
    const s = Math.SQRT1_2;
    const viaMapping = planToScene([s, s], origin);
    const d = pageAngleToSceneDirection(45);
    expect(d.x).toBeCloseTo(viaMapping.x);
    expect(d.z).toBeCloseTo(viaMapping.z);
  });
});

describe('SURFACE_LIFTS', () => {
  it('holds the four fixed offsets', () => {
    expect(SURFACE_LIFTS).toEqual({
      ground: 0,
      lawn: 0.01,
      poolWater: 0.015,
      flatPatioOrPath: 0.02,
    });
  });

  it('is frozen', () => {
    expect(Object.isFrozen(SURFACE_LIFTS)).toBe(true);
  });
});
