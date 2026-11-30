// Feature: designer-polish, Property 2: My_Yard directions
// **Validates: Requirements 1.3, 1.4, 1.5**
// Literal expectations for My yard (northAngle 90): the south window looks to the page-left,
// the winter sun is on the page-right, and shadows fall to the page-left.
import { describe, expect, it } from 'vitest';
import { bedroomView } from './cameraPresets';
import { MY_YARD_LITE, MY_YARD_LITE_CHECK } from './myYardLite.testData';
import { buildScene } from './sceneBuilder';
import { groundShadowOf } from './threeMath';

describe('My yard directions (Property 2)', () => {
  const scene = buildScene(MY_YARD_LITE, MY_YARD_LITE_CHECK, 'winter', {});
  const south = scene.objects.find((o) => o.kind === 'window' && o.sourceId === 'w-south')!;

  it('the south window view points to the page-left (scene -x)', () => {
    const pose = bedroomView(south.position, south.facingPageAngleDeg!);
    const dx = pose.target.x - pose.position.x;
    const dz = pose.target.z - pose.position.z;
    expect(dx).toBeCloseTo(-1, 9);
    expect(dz).toBeCloseTo(0, 9);
  });

  it('the winter sun is on the page-right (scene +x)', () => {
    expect(scene.sun.direction!.x).toBeGreaterThan(0.5);
  });

  it('winter shadows fall to the page-left (scene -x)', () => {
    const s = groundShadowOf({ x: 0, y: 5, z: 0 }, scene.sun.direction!);
    expect(s.x).toBeLessThan(0);
  });
});
