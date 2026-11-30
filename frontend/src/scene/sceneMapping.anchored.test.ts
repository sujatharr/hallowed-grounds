// Rung 1 of the designer-polish direction ladder. Expectations are literals, not an inverse
// of the mapping, so a rotated formula cannot pass by round-tripping.
import { describe, expect, it } from 'vitest';
import { pageAngleToSceneDirection } from './sceneMapping';

describe('pageAngleToSceneDirection (anchored literals)', () => {
  it('0 degrees points to the top of the page (scene -z)', () => {
    const d = pageAngleToSceneDirection(0);
    expect(d.x).toBeCloseTo(0, 9);
    expect(d.z).toBeCloseTo(-1, 9);
  });

  it('90 degrees points to the right of the page (scene +x)', () => {
    const d = pageAngleToSceneDirection(90);
    expect(d.x).toBeCloseTo(1, 9);
    expect(d.z).toBeCloseTo(0, 9);
  });

  it('180 degrees points to the bottom of the page (scene +z)', () => {
    const d = pageAngleToSceneDirection(180);
    expect(d.x).toBeCloseTo(0, 9);
    expect(d.z).toBeCloseTo(1, 9);
  });

  it('270 degrees points to the left of the page (scene -x)', () => {
    const d = pageAngleToSceneDirection(270);
    expect(d.x).toBeCloseTo(-1, 9);
    expect(d.z).toBeCloseTo(0, 9);
  });
});
