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

function framedPose(box: LotBoundingBox, pageAngleDeg: number): CameraPose {
  const width = box.maxX - box.minX;
  const height = box.maxY - box.minY;
  const radius = Math.max(Math.hypot(width, height) / 2, 1);
  const vHalf = (PRESET_VERTICAL_FOV_DEG * Math.PI) / 360;
  const hHalf = Math.atan(Math.tan(vHalf) * HERO_ASPECT);
  const distance = radius / Math.sin(Math.min(vHalf, hHalf));
  const elevation = (HERO_ELEVATION_DEG * Math.PI) / 180;
  const dir = pageAngleToSceneDirection(pageAngleDeg);
  const ground = distance * Math.cos(elevation);
  return {
    position: { x: dir.x * ground, y: distance * Math.sin(elevation), z: dir.z * ground },
    target: { x: 0, y: 0, z: 0 },
  };
}

/** Camera on the north side of the lot, looking at the lot centre (Req 13.5, 13.5a, 13.5b). */
export function heroView(box: LotBoundingBox, northPageAngleDeg: number): CameraPose {
  return framedPose(box, northPageAngleDeg);
}

/** Camera at the bottom of the page looking up the page, framing the lot (Req 13.3). */
export function resetView(box: LotBoundingBox): CameraPose {
  return framedPose(box, RESET_PAGE_ANGLE_DEG);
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
