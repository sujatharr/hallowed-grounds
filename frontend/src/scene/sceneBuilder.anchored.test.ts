// Rungs 3 and 4 of the designer-polish direction ladder, with literal expectations.
import { describe, expect, it } from 'vitest';
import { bedroomView } from './cameraPresets';
import { MY_YARD_LITE, MY_YARD_LITE_CHECK } from './myYardLite.testData';
import { buildScene } from './sceneBuilder';

const COLOURS = {};

describe('buildScene sun for My yard in winter (anchored literals)', () => {
  const scene = buildScene(MY_YARD_LITE, MY_YARD_LITE_CHECK, 'winter', COLOURS);

  it('the winter sun comes from the page-right: direction has x > 0 and no z part', () => {
    expect(scene.sun.available).toBe(true);
    expect(scene.sun.direction!.x).toBeGreaterThan(0.5);
    expect(Math.abs(scene.sun.direction!.z)).toBeLessThan(1e-9);
  });

  it('the sun is above the horizon', () => {
    expect(scene.sun.direction!.y).toBeGreaterThan(0);
  });
});

describe('bedroomView for the south window of My yard (anchored literals)', () => {
  const scene = buildScene(MY_YARD_LITE, MY_YARD_LITE_CHECK, 'winter', COLOURS);

  it('the window object keeps the server page angle 270', () => {
    const w = scene.objects.find((o) => o.kind === 'window' && o.sourceId === 'w-south')!;
    expect(w.facingPageAngleDeg).toBe(270);
  });

  it('looks to the page-left: target x is less than camera x, same z', () => {
    const w = scene.objects.find((o) => o.kind === 'window' && o.sourceId === 'w-south')!;
    const pose = bedroomView({ x: w.position.x, z: w.position.z }, w.facingPageAngleDeg!);
    expect(pose.target.x).toBeLessThan(pose.position.x);
    expect(pose.target.z).toBeCloseTo(pose.position.z, 9);
  });

  it('the west window looks to the page-top (scene -z)', () => {
    const w = scene.objects.find((o) => o.kind === 'window' && o.sourceId === 'w-west')!;
    const pose = bedroomView({ x: w.position.x, z: w.position.z }, w.facingPageAngleDeg!);
    expect(pose.target.z).toBeLessThan(pose.position.z);
    expect(pose.target.x).toBeCloseTo(pose.position.x, 9);
  });

  it('the pool lies at a smaller scene z than the Bedroom (the pool is page-top)', () => {
    const pool = scene.objects.find((o) => o.sourceId === 'pool')!;
    const room = scene.objects.find((o) => o.sourceId === 'room')!;
    expect(pool.position.z).toBeLessThan(room.position.z);
  });
});
