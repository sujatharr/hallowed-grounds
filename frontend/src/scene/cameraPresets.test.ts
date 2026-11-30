import { describe, expect, it } from 'vitest';
import {
  BEDROOM_OUTWARD_OFFSET_M,
  EYE_HEIGHT_M,
  HERO_ASPECT,
  HERO_ELEVATION_DEG,
  bedroomView,
  heroView,
  resetView,
} from './cameraPresets';
import type { LotBoundingBox } from './sceneTypes';

const box: LotBoundingBox = { minX: 0, minY: 0, maxX: 20, maxY: 10 };

describe('constants', () => {
  it('has the specified values', () => {
    expect(EYE_HEIGHT_M).toBe(1.5);
    expect(BEDROOM_OUTWARD_OFFSET_M).toBe(0.3);
    expect(HERO_ELEVATION_DEG).toBe(35);
    expect(HERO_ASPECT).toBeCloseTo(16 / 9, 10);
  });
});

describe('heroView', () => {
  it('with northAngle 0 puts the camera at the top of the page looking down the page', () => {
    const pose = heroView(box, 0);
    expect(pose.position.x).toBeCloseTo(0, 6);
    expect(pose.position.z).toBeLessThan(0); // top of page is -z
    expect(pose.position.y).toBeGreaterThan(0);
    expect(pose.target).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('sits about 35 degrees above the ground', () => {
    const pose = heroView(box, 90);
    const horizontal = Math.hypot(pose.position.x - pose.target.x, pose.position.z - pose.target.z);
    const elevation = (Math.atan2(pose.position.y - pose.target.y, horizontal) * 180) / Math.PI;
    expect(elevation).toBeCloseTo(HERO_ELEVATION_DEG, 6);
    expect(pose.position.x).toBeGreaterThan(0); // north on the right of the page
  });

  it('is identical for the same inputs', () => {
    expect(heroView(box, 123)).toEqual(heroView(box, 123));
  });

  it('is further away for a bigger lot', () => {
    const big = { minX: 0, minY: 0, maxX: 40, maxY: 20 };
    expect(heroView(big, 0).position.y).toBeGreaterThan(heroView(box, 0).position.y);
  });
});

describe('resetView', () => {
  it('puts the camera at the bottom of the page looking up the page', () => {
    const pose = resetView(box);
    expect(pose.position.x).toBeCloseTo(0, 6);
    expect(pose.position.z).toBeGreaterThan(0); // bottom of page is +z
    expect(pose.position.y).toBeGreaterThan(0);
    expect(pose.target).toEqual({ x: 0, y: 0, z: 0 });
  });
});

describe('bedroomView', () => {
  it('worked example: window at (2, 3) facing the right of the page (90 degrees)', () => {
    const pose = bedroomView({ x: 2, z: 3 }, 90);
    expect(pose.position.x).toBeCloseTo(2.3, 9);
    expect(pose.position.y).toBe(1.5);
    expect(pose.position.z).toBeCloseTo(3, 9);
    expect(pose.target.x).toBeCloseTo(3.3, 9);
    expect(pose.target.y).toBe(1.5);
    expect(pose.target.z).toBeCloseTo(3, 9);
  });

  it('window facing the top of the page (0 degrees) looks along -z', () => {
    const pose = bedroomView({ x: 0, z: 0 }, 0);
    expect(pose.position.x).toBeCloseTo(0, 9);
    expect(pose.position.z).toBeCloseTo(-0.3, 9);
    expect(pose.target.z).toBeLessThan(pose.position.z);
    expect(pose.target.y).toBe(pose.position.y);
  });
});
