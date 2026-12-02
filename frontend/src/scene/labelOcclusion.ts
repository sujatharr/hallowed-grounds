// Pure label occlusion for the 3D view. No React, no Three.js and no DOM.
//
// A label is hidden when the straight line from the camera to its anchor passes through a building
// (a house or a garage). The labels are DOM elements, so there is no depth test; this module decides
// instead. LabelOcclusionCache keeps the answer between frames: it recomputes only when the camera
// has moved, and at most once per interval, so orbiting and animation frames stay cheap.
import type { SceneObject } from './sceneTypes';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

type Pt = { x: number; z: number };

/** A building as a prism: its footprint in scene x/z, standing on the ground, `height` metres tall. */
export interface Occluder {
  id: string;
  footprint: Pt[];
  height: number;
}

/** The anchor end of the line is shortened by this much, so a label resting on a wall face is not hidden by that wall. */
export const ANCHOR_TOLERANCE_M = 0.05;
/** A camera that moved less than this on every axis counts as not moved. */
export const CAMERA_EPSILON_M = 1e-3;
/** The shortest time between two occlusion passes while the camera moves. */
export const OCCLUSION_MIN_INTERVAL_MS = 100;

/** Structure types that hide labels. The Glossary defines a Building as a house or a garage. */
const BUILDING_TYPES: readonly string[] = ['house', 'garage'];

/** House and garage objects that have a footprint of at least 3 points and a height above 0. */
export function buildOccluders(objects: readonly SceneObject[]): Occluder[] {
  const out: Occluder[] = [];
  for (const o of objects) {
    if (o.kind !== 'structure' || o.structureType === undefined || !BUILDING_TYPES.includes(o.structureType)) continue;
    const footprint = o.footprint;
    const height = o.dimensions.height;
    if (!footprint || footprint.length < 3 || height === undefined || !(height > 0)) continue;
    out.push({ id: o.id, footprint, height });
  }
  return out;
}

const finite3 = (v: Vec3): boolean => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);

function pointInPolygon(p: Pt, poly: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i]!;
    const b = poly[j]!;
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
  }
  return inside;
}

const cross = (ax: number, az: number, bx: number, bz: number): number => ax * bz - az * bx;

/** True when segment p1-p2 touches or crosses segment p3-p4 (in x/z). */
function segmentsIntersect(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const d1 = cross(p4.x - p3.x, p4.z - p3.z, p1.x - p3.x, p1.z - p3.z);
  const d2 = cross(p4.x - p3.x, p4.z - p3.z, p2.x - p3.x, p2.z - p3.z);
  const d3 = cross(p2.x - p1.x, p2.z - p1.z, p3.x - p1.x, p3.z - p1.z);
  const d4 = cross(p2.x - p1.x, p2.z - p1.z, p4.x - p1.x, p4.z - p1.z);
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return true;
  const onSegment = (a: Pt, b: Pt, c: Pt): boolean =>
    Math.min(a.x, b.x) <= c.x && c.x <= Math.max(a.x, b.x) && Math.min(a.z, b.z) <= c.z && c.z <= Math.max(a.z, b.z);
  if (d1 === 0 && onSegment(p3, p4, p1)) return true;
  if (d2 === 0 && onSegment(p3, p4, p2)) return true;
  if (d3 === 0 && onSegment(p1, p2, p3)) return true;
  if (d4 === 0 && onSegment(p1, p2, p4)) return true;
  return false;
}

/** The part of the segment a-b (parameter 0 to 1) whose height lies between 0 and `height`, or null when none. */
function clipToHeight(a: Vec3, b: Vec3, height: number): [number, number] | null {
  const dy = b.y - a.y;
  if (dy === 0) return a.y >= 0 && a.y <= height ? [0, 1] : null;
  const tAtGround = (0 - a.y) / dy;
  const tAtRoof = (height - a.y) / dy;
  const lo = Math.max(0, Math.min(tAtGround, tAtRoof));
  const hi = Math.min(1, Math.max(tAtGround, tAtRoof));
  return lo <= hi ? [lo, hi] : null;
}

function passesThrough(a: Vec3, b: Vec3, occ: Occluder): boolean {
  if (occ.footprint.length < 3 || !(occ.height > 0)) return false;
  // Quick reject: the segment's x/z box must meet the footprint's box.
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of occ.footprint) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
  }
  if (Math.max(a.x, b.x) < minX || Math.min(a.x, b.x) > maxX) return false;
  if (Math.max(a.z, b.z) < minZ || Math.min(a.z, b.z) > maxZ) return false;

  const range = clipToHeight(a, b, occ.height);
  if (!range) return false;
  const at = (t: number): Pt => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
  const q0 = at(range[0]);
  const q1 = at(range[1]);
  if (pointInPolygon(q0, occ.footprint) || pointInPolygon(q1, occ.footprint)) return true;
  for (let i = 0; i < occ.footprint.length; i++) {
    const e0 = occ.footprint[i]!;
    const e1 = occ.footprint[(i + 1) % occ.footprint.length]!;
    if (segmentsIntersect(q0, q1, e0, e1)) return true;
  }
  return false;
}

/**
 * True when the straight line from the camera to the anchor passes through an occluder. An anchor inside
 * a building counts as hidden. A line that stays above the roof is not hidden. A non-finite camera or anchor
 * is never hidden, so a bad value cannot make a label vanish.
 */
export function isAnchorHidden(camera: Vec3, anchor: Vec3, occluders: readonly Occluder[]): boolean {
  if (!finite3(camera) || !finite3(anchor)) return false;
  const dx = anchor.x - camera.x;
  const dy = anchor.y - camera.y;
  const dz = anchor.z - camera.z;
  const len = Math.hypot(dx, dy, dz);
  if (!(len > ANCHOR_TOLERANCE_M)) return false;
  const k = ANCHOR_TOLERANCE_M / len;
  const end: Vec3 = { x: anchor.x - dx * k, y: anchor.y - dy * k, z: anchor.z - dz * k };
  return occluders.some((occ) => passesThrough(camera, end, occ));
}

export interface OcclusionUpdate {
  /** Ids of the labels to hide. */
  hiddenIds: ReadonlySet<string>;
  /** True when this call ran the occlusion test. */
  recomputed: boolean;
  /** True when the camera moved but the last pass was too recent, so `hiddenIds` is the older answer. */
  stale: boolean;
}

/**
 * Remembers which labels are hidden for one scene. Create a new cache whenever the scene is rebuilt.
 * `update` runs the occlusion test only when the camera has moved, and at most once per `minIntervalMs`.
 */
export class LabelOcclusionCache {
  private readonly labels: readonly { id: string; anchor: Vec3 }[];
  private readonly occluders: readonly Occluder[];
  private readonly minIntervalMs: number;
  private lastCamera: Vec3 | null = null;
  private lastAt = 0;
  private hidden: ReadonlySet<string> = new Set();

  constructor(
    labels: readonly { id: string; anchor: Vec3 }[],
    occluders: readonly Occluder[],
    minIntervalMs: number = OCCLUSION_MIN_INTERVAL_MS,
  ) {
    this.labels = labels;
    this.occluders = occluders;
    this.minIntervalMs = minIntervalMs;
  }

  update(camera: Vec3, nowMs: number): OcclusionUpdate {
    const last = this.lastCamera;
    if (last !== null) {
      const moved =
        Math.abs(camera.x - last.x) > CAMERA_EPSILON_M ||
        Math.abs(camera.y - last.y) > CAMERA_EPSILON_M ||
        Math.abs(camera.z - last.z) > CAMERA_EPSILON_M;
      if (!moved) return { hiddenIds: this.hidden, recomputed: false, stale: false };
      if (nowMs - this.lastAt < this.minIntervalMs) return { hiddenIds: this.hidden, recomputed: false, stale: true };
    }
    const next = new Set<string>();
    if (this.occluders.length > 0) {
      for (const l of this.labels) if (isAnchorHidden(camera, l.anchor, this.occluders)) next.add(l.id);
    }
    this.hidden = next;
    this.lastCamera = { x: camera.x, y: camera.y, z: camera.z };
    this.lastAt = nowMs;
    return { hiddenIds: next, recomputed: true, stale: false };
  }
}
