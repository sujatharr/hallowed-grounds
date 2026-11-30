// Rung 5 of the designer-polish direction ladder: the maths the Three_Layer uses, with literals.
import { describe, expect, it } from 'vitest';
import { MY_YARD_LITE, MY_YARD_LITE_CHECK } from './myYardLite.testData';
import { buildScene } from './sceneBuilder';
import { groundShadowOf, shapePointToMesh, sceneToShapePoint, sunLightPosition, windowRotationY } from './threeMath';

const scene = buildScene(MY_YARD_LITE, MY_YARD_LITE_CHECK, 'winter', {});

describe('sun light and shadows for My yard in winter', () => {
  it('the light sits on the page-right (x > 0) with no z offset', () => {
    const p = sunLightPosition(scene.sun.direction!, 40);
    expect(p.x).toBeGreaterThan(10);
    expect(Math.abs(p.z)).toBeLessThan(1e-6);
    expect(p.y).toBeGreaterThan(0);
  });

  it('a 5 m high point at the origin casts its shadow to the page-left (x < 0)', () => {
    const s = groundShadowOf({ x: 0, y: 5, z: 0 }, scene.sun.direction!);
    expect(s.x).toBeLessThan(-1);
    expect(Math.abs(s.z)).toBeLessThan(1e-6);
  });
});

describe('window panel rotation', () => {
  it('a window facing the page-left (270) turns to face scene -x', () => {
    // rotation about y by -90 degrees turns +z to -x
    expect(windowRotationY(270)).toBeCloseTo(-Math.PI / 2, 9);
  });

  it('a window facing the page-top (0) turns to face scene -z', () => {
    expect(Math.abs(windowRotationY(0))).toBeCloseTo(Math.PI, 9);
  });

  it('a window facing the page-bottom (180) keeps +z', () => {
    expect(windowRotationY(180)).toBeCloseTo(0, 9);
  });
});

describe('footprint to mesh placement', () => {
  it('a scene point survives the shape and mesh conversion with z unchanged', () => {
    const origin = { x: 1, z: -2 };
    const point = { x: 3, z: -7 };
    const s = sceneToShapePoint(point, origin);
    expect(s).toEqual({ u: 2, v: 5 });
    const m = shapePointToMesh(s, 0.2);
    // relative to the origin: x 2, z -5, which is the scene point minus the origin
    expect(m.x).toBe(2);
    expect(m.z).toBe(-5);
    expect(m.y).toBe(0.2);
  });

  it('the pool is at a smaller scene z than the Bedroom, so it is drawn at the page-top', () => {
    const pool = scene.objects.find((o) => o.sourceId === 'pool')!;
    const room = scene.objects.find((o) => o.sourceId === 'room')!;
    expect(pool.position.z).toBeLessThan(room.position.z);
  });
});
