// Pure camera presets. No three and no React imports.
//
// Scene space is centred on the lot's bounding box centre, so the lot centre is (0, 0, 0).
import { pageAngleToSceneDirection } from './sceneMapping';
import type { LotBoundingBox } from './sceneTypes';

export interface CameraPose {
  position: { x: number; y: number; z: number };
  target: { x: number; y: number; z: number };
}

export const EYE_HEIGHT_M = 1.5;
export const BEDROOM_OUTWARD_OFFSET_M = 0.3;
export const HERO_ELEVATION_DEG = 35;
export const HERO_ASPECT = 16 / 9;
/** Vertical field of view the hero and reset distances are computed for. The renderer must use the same value. */
export const PRESET_VERTICAL_FOV_DEG = 45;

const RESET_PAGE_ANGLE_DEG = 180; // bottom of the page

/** The share of the canvas width the lot's ground outline fills in the hero and reset views. */
export const FILL_TARGET = 0.8;
/** The lot's outline may fill at most this share of the canvas height, so it is never cut off. */
export const VERTICAL_FILL_LIMIT = 0.95;
const SOLVER_ITERATIONS = 60;

type Vec = { x: number; y: number; z: number };
const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const dot = (a: Vec, b: Vec): number => a.x * b.x + a.y * b.y + a.z * b.z;
const cross = (a: Vec, b: Vec): Vec => ({
  x: a.y * b.z - a.z * b.y,
  y: a.z * b.x - a.x * b.z,
  z: a.x * b.y - a.y * b.x,
});
const normalise = (a: Vec): Vec => {
  const len = Math.hypot(a.x, a.y, a.z) || 1;
  return { x: a.x / len, y: a.y / len, z: a.z / len };
};

/**
 * How much of the canvas the lot's ground outline fills, seen from `pose` (perspective, looking at
 * the target with the scene's up axis up). `width` is the share of the canvas width, `height` the
 * share of the canvas height. Both are Infinity when a corner is behind the camera. The lot corners
 * are taken at ground height, in the same scene space as the presets (centred on the lot).
 */
export function projectedSpans(
  pose: CameraPose,
  box: LotBoundingBox,
  fovDeg: number,
  aspect: number,
): { width: number; height: number } {
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  const corners: Vec[] = [
    [box.minX, box.minY],
    [box.maxX, box.minY],
    [box.maxX, box.maxY],
    [box.minX, box.maxY],
  ].map(([x, y]) => ({ x: x! - cx, y: 0, z: -(y! - cy) }));
  const forward = normalise(sub(pose.target, pose.position));
  const right = normalise(cross(forward, { x: 0, y: 1, z: 0 }));
  const up = cross(right, forward);
  const tanV = Math.tan((fovDeg * Math.PI) / 360);
  const tanH = tanV * aspect;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of corners) {
    const v = sub(p, pose.position);
    const depth = dot(v, forward);
    if (depth <= 1e-6) return { width: Infinity, height: Infinity };
    const nx = dot(v, right) / (depth * tanH);
    const ny = dot(v, up) / (depth * tanV);
    minX = Math.min(minX, nx);
    maxX = Math.max(maxX, nx);
    minY = Math.min(minY, ny);
    maxY = Math.max(maxY, ny);
  }
  return { width: (maxX - minX) / 2, height: (maxY - minY) / 2 };
}

function poseAt(distance: number, pageAngleDeg: number): CameraPose {
  const elevation = (HERO_ELEVATION_DEG * Math.PI) / 180;
  const dir = pageAngleToSceneDirection(pageAngleDeg);
  const ground = distance * Math.cos(elevation);
  return {
    position: { x: dir.x * ground, y: distance * Math.sin(elevation), z: dir.z * ground },
    target: { x: 0, y: 0, z: 0 },
  };
}

/** The smallest distance at which `measure` is at or below `limit`. `measure` only shrinks as the camera moves away. */
function solveDistance(low: number, high: number, measure: (distance: number) => number, limit: number): number {
  let lo = low;
  let hi = high;
  for (let i = 0; i < SOLVER_ITERATIONS; i++) {
    const mid = (lo + hi) / 2;
    if (measure(mid) > limit) lo = mid;
    else hi = mid;
  }
  return hi;
}

function framedPose(box: LotBoundingBox, pageAngleDeg: number, aspect: number): CameraPose {
  const diagonal = Math.max(Math.hypot(box.maxX - box.minX, box.maxY - box.minY), 1);
  const spans = (distance: number) => projectedSpans(poseAt(distance, pageAngleDeg), box, PRESET_VERTICAL_FOV_DEG, aspect);
  const low = diagonal * 0.05;
  const high = diagonal * 200;
  const forWidth = solveDistance(low, high, (d) => spans(d).width, FILL_TARGET);
  const forHeight = solveDistance(low, high, (d) => spans(d).height, VERTICAL_FILL_LIMIT);
  return poseAt(Math.max(forWidth, forHeight), pageAngleDeg);
}

/**
 * Camera on the north side of the lot, looking at the lot centre (Req 13.5, 13.5a, 13.5b). The lot
 * fills about 80% of the canvas width at the given canvas aspect (width / height), unless that would
 * cut the lot off at the top or bottom.
 */
export function heroView(box: LotBoundingBox, northPageAngleDeg: number, aspect: number = HERO_ASPECT): CameraPose {
  return framedPose(box, northPageAngleDeg, aspect);
}

/** Camera at the bottom of the page looking up the page, framing the lot the same way (Req 13.3). */
export function resetView(box: LotBoundingBox, aspect: number = HERO_ASPECT): CameraPose {
  return framedPose(box, RESET_PAGE_ANGLE_DEG, aspect);
}

/** Camera just outside the window, at eye height, looking level along the page angle (Req 13.5d). */
export function bedroomView(
  windowScenePosition: { x: number; z: number },
  pageAngleDeg: number,
): CameraPose {
  const dir = pageAngleToSceneDirection(pageAngleDeg);
  const x = windowScenePosition.x + dir.x * BEDROOM_OUTWARD_OFFSET_M;
  const z = windowScenePosition.z + dir.z * BEDROOM_OUTWARD_OFFSET_M;
  return {
    position: { x, y: EYE_HEIGHT_M, z },
    target: { x: x + dir.x, y: EYE_HEIGHT_M, z: z + dir.z },
  };
}
