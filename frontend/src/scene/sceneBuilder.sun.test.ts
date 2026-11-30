import { describe, expect, it } from 'vitest';
import type { CheckResult, Design } from '../api/types';
import { buildScene } from './sceneBuilder';

const design: Design = {
  id: 'd1',
  name: 'D',
  postcode: '2000',
  northAngle: 0,
  lotBoundary: [[0, 0], [30, 0], [30, 40], [0, 40]],
  structures: [],
  beds: [],
  plantPlacements: [],
};
const check = (sceneSun?: CheckResult['sceneSun']): CheckResult =>
  ({ beds: [], warnings: [], unknownPlantIds: [], plants: {}, sceneSun }) as unknown as CheckResult;

describe('buildScene sun and fog', () => {
  it('is unavailable without sceneSun or without a check result', () => {
    expect(buildScene(design, null, 'summer', {}).sun.available).toBe(false);
    expect(buildScene(design, check(), 'winter', {}).sun.available).toBe(false);
  });

  it('picks the entry of the current season', () => {
    const c = check({
      summer: { altitudeDeg: 70, pageAngleDeg: 0, sunUp: true },
      winter: { altitudeDeg: 30, pageAngleDeg: 90, sunUp: false },
    });
    const sm = buildScene(design, c, 'summer', {}).sun;
    expect(sm).toMatchObject({ available: true, sunUp: true, altitudeDeg: 70 });
    const wi = buildScene(design, c, 'winter', {}).sun;
    expect(wi).toMatchObject({ available: true, sunUp: false, altitudeDeg: 30 });
  });

  it('page angle 0 puts the sun at the top of the page (-z), 90 at the right (+x)', () => {
    const at = (a: number) =>
      buildScene(design, check({
        summer: { altitudeDeg: 45, pageAngleDeg: a, sunUp: true },
        winter: { altitudeDeg: 45, pageAngleDeg: a, sunUp: true },
      }), 'summer', {}).sun.direction!;
    expect(at(0).z).toBeLessThan(0);
    expect(at(0).x).toBeCloseTo(0);
    expect(at(90).x).toBeGreaterThan(0);
    expect(at(0).y).toBeCloseTo(Math.sin(Math.PI / 4));
  });

  it('horizontal direction round-trips to the page angle', () => {
    for (const a of [0, 37.5, 90, 181, 270, 359.9]) {
      const d = buildScene(design, check({
        summer: { altitudeDeg: 25, pageAngleDeg: a, sunUp: true },
        winter: { altitudeDeg: 25, pageAngleDeg: a, sunUp: true },
      }), 'summer', {}).sun.direction!;
      // page angle from scene x/z: up the page is -z
      const back = ((Math.atan2(d.x, -d.z) * 180) / Math.PI + 360) % 360;
      expect(Math.abs(((back - a + 540) % 360) - 180)).toBeLessThan(0.001);
    }
  });

  it('fog is based on the lot diagonal and keeps the whole lot visible', () => {
    const f = buildScene(design, null, 'summer', {}).fog;
    const diag = 50;
    expect(f.near).toBeGreaterThanOrEqual(diag);
    expect(f.far).toBeGreaterThan(f.near);
    expect(f.far).toBeGreaterThanOrEqual(diag * 4);
  });
});
