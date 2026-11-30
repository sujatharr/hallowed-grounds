// Pure plan <-> scene mapping. No three and no React imports.
//
// Plan: metres, x right, y up the page. Scene: x right, y up (height), and
// z towards the viewer, so up the page (+y plan) is -z in the scene.
import type { Point } from '../api/types';

export interface SceneMappingOrigin {
  /** Centre of the lot boundary's bounding box, in plan metres. */
  centreX: number;
  centreY: number;
}

/** Centre of the bounding box of a set of plan points. */
export function boundingBoxCentre(points: readonly Point[]): SceneMappingOrigin {
  if (points.length === 0) return { centreX: 0, centreY: 0 };
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [x, y] of points) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { centreX: (minX + maxX) / 2, centreY: (minY + maxY) / 2 };
}

/** Plan point to scene x/z: `x - centreX`, `-(y - centreY)`. */
export function planToScene(point: Point, origin: SceneMappingOrigin): { x: number; z: number } {
  return { x: point[0] - origin.centreX, z: -(point[1] - origin.centreY) };
}

/** Inverse of `planToScene` for the same origin. */
export function sceneToPlan(scene: { x: number; z: number }, origin: SceneMappingOrigin): Point {
  return [scene.x + origin.centreX, -scene.z + origin.centreY];
}

/** Height in metres to scene y, with no offset or scaling. */
export function heightToSceneY(heightMetres: number): number {
  return heightMetres;
}

/**
 * A page angle (degrees clockwise from the top of the page) as a horizontal
 * unit direction in the scene. 0 is up the page (-z), 90 is the right (+x).
 * This is the one formula for it, shared by the sun and the camera presets.
 */
export function pageAngleToSceneDirection(pageAngleDeg: number): { x: number; z: number } {
  const rad = (pageAngleDeg * Math.PI) / 180;
  const planDx = Math.sin(rad);
  const planDy = Math.cos(rad);
  return planToScene([planDx, planDy], { centreX: 0, centreY: 0 });
}
