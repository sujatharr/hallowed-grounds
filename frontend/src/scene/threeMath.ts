// Pure maths that the Three_Layer (ThreeRenderer.tsx) uses, kept here so it can be tested
// without WebGL. No three and no React imports.
import { pageAngleToSceneDirection } from './sceneMapping';

/** Where the directional sun light sits: out along the direction towards the sun, `diag` metres away. */
export function sunLightPosition(
  direction: { x: number; y: number; z: number },
  diag: number,
): { x: number; y: number; z: number } {
  return {
    x: direction.x * diag,
    y: Math.max(direction.y, 0.2) * diag,
    z: direction.z * diag,
  };
}

/** Rotation about the vertical axis that turns a +z facing panel to face a page angle. */
export function windowRotationY(pageAngleDeg: number): number {
  const dir = pageAngleToSceneDirection(pageAngleDeg);
  return Math.atan2(dir.x, dir.z);
}

/** A scene point as the 2D shape coordinates (u, v) of a mesh whose origin is `origin`. */
export function sceneToShapePoint(
  point: { x: number; z: number },
  origin: { x: number; z: number },
): { u: number; v: number } {
  return { u: point.x - origin.x, v: -(point.z - origin.z) };
}

/**
 * Where a shape point (u, v), extruded to `depth`, ends up relative to the mesh origin after the
 * extrusion is rotated by -90 degrees about the x axis (shape y becomes -z, extrusion z becomes up).
 */
export function shapePointToMesh(
  shape: { u: number; v: number },
  depth: number,
): { x: number; y: number; z: number } {
  return { x: shape.u, y: depth, z: -shape.v };
}

/**
 * Where the shadow of a point at (x, y, z) lands on the ground (y = 0), for a light that
 * shines from the direction `towardsSun` (a vector pointing at the sun).
 */
export function groundShadowOf(
  point: { x: number; y: number; z: number },
  towardsSun: { x: number; y: number; z: number },
): { x: number; z: number } {
  const t = towardsSun.y > 0 ? point.y / towardsSun.y : 0;
  return { x: point.x - towardsSun.x * t, z: point.z - towardsSun.z * t };
}
