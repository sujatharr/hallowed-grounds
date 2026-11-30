// Pure plant shapes for the 3D view. A plant is drawn as a handful of simple parts (ellipsoids,
// blades, fronds, a mat, flower dots) so it reads as a plant and not as one ball on a stalk.
// No Three.js and no React imports. Positions are offsets from the placement, in scene x/z metres.
//
// Footprint and height come from the caller: the footprint is the placement's own spread, the same
// value the 2D plan draws, and the height is the plant's mature height. Every part lies inside a
// circle of radius spread / 2 and below `height`. Variation comes from a seeded generator, so the
// same placement id always gives the same shape.
import type { SymbolForm } from '../plants/symbolFor';

export type PartKind = 'ellipsoid' | 'dot' | 'blade' | 'frond' | 'mat';

export interface PlantPart {
  kind: PartKind;
  /** Centre of an ellipsoid or dot, or the base of a blade or frond. Offset from the placement. */
  x: number;
  z: number;
  /** Centre height of an ellipsoid or dot, or base height of a blade, frond or mat, above the bed surface. */
  y: number;
  /** Horizontal radius (ellipsoid, dot), length (blade), or horizontal reach (frond). */
  rx: number;
  /** Vertical radius (ellipsoid, dot), width (blade), rise (frond), or thickness (mat). */
  ry: number;
  /** Blade and frond: the direction it leans or reaches, as an angle in the scene x/z plane (cos, sin). */
  yawDeg: number;
  /** Blade: lean from upright, degrees. */
  tiltDeg: number;
  /** Mat: the irregular outline, in scene x/z. */
  outline?: { x: number; z: number }[];
  /** Set by the Scene_Builder for the flower dots of a plant in its normal fill. */
  colour?: string;
}

/** No plant is drawn with more parts than this. */
export const MAX_PLANT_PARTS = 12;

/** A 32-bit seed from a string (FNV-1a), so a placement id always gives the same shape. */
export function hashSeed(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Small seeded random generator (mulberry32). Returns numbers in [0, 1). */
function rngFrom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TAU = Math.PI * 2;
const between = (rng: () => number, lo: number, hi: number): number => lo + (hi - lo) * rng();
const wholeBetween = (rng: () => number, lo: number, hi: number): number => lo + Math.floor(rng() * (hi - lo + 1));
const deg = (rad: number): number => (rad * 180) / Math.PI;

/** 3 to 5 overlapping ellipsoids. The first is the tall centre, the second sits on the bed surface. */
function cluster(R: number, H: number, rng: () => number): PlantPart[] {
  const n = wholeBetween(rng, 3, 5);
  const parts: PlantPart[] = [];
  for (let i = 0; i < n; i++) {
    const d = i === 0 ? 0 : between(rng, 0.1, 0.35) * R;
    const angle = rng() * TAU;
    const rx = Math.min(between(rng, 0.5, 0.7) * R, R - d);
    const ry = (i === 0 ? 0.42 : between(rng, 0.3, 0.5)) * H;
    // t = 1 puts the top of the ellipsoid at the plant's height, t = 0 puts its bottom on the bed.
    const t = i === 0 ? 1 : i === 1 ? 0 : between(rng, 0, 0.5);
    parts.push({
      kind: 'ellipsoid',
      x: Math.cos(angle) * d,
      z: Math.sin(angle) * d,
      y: ry + t * (H - 2 * ry),
      rx,
      ry,
      yawDeg: 0,
      tiltDeg: 0,
    });
  }
  return parts;
}

/** 4 to 7 small flower dots on the upper surface of the cluster, kept inside the ellipsoids. */
function flowerDots(ellipsoids: PlantPart[], rng: () => number): PlantPart[] {
  const n = wholeBetween(rng, 4, 7);
  const dots: PlantPart[] = [];
  for (let i = 0; i < n; i++) {
    const host = ellipsoids[Math.floor(rng() * ellipsoids.length)]!;
    const theta = rng() * TAU;
    const elevation = between(rng, 0.3, 1); // sine of the angle above the horizon, 0.3 to 1
    const flat = Math.sqrt(Math.max(0, 1 - elevation * elevation));
    dots.push({
      kind: 'dot',
      x: host.x + 0.88 * host.rx * flat * Math.cos(theta),
      z: host.z + 0.88 * host.rx * flat * Math.sin(theta),
      y: host.y + 0.88 * host.ry * elevation,
      rx: 0.1 * Math.min(host.rx, host.ry),
      ry: 0.1 * Math.min(host.rx, host.ry),
      yawDeg: 0,
      tiltDeg: 0,
    });
  }
  return dots;
}

/** 4 to 6 low mounds, each at most 45% of the plant's height. */
function mounds(R: number, H: number, rng: () => number): PlantPart[] {
  const n = wholeBetween(rng, 4, 6);
  const parts: PlantPart[] = [];
  for (let i = 0; i < n; i++) {
    const rx = between(rng, 0.28, 0.4) * R;
    const ry = between(rng, 0.18, 0.225) * H;
    const d = rng() * (R - rx);
    const angle = (i / n) * TAU + between(rng, -0.3, 0.3);
    parts.push({ kind: 'ellipsoid', x: Math.cos(angle) * d, z: Math.sin(angle) * d, y: ry, rx, ry, yawDeg: 0, tiltDeg: 0 });
  }
  return parts;
}

/** 7 to 11 thin upright blades fanning out from near the centre, leaning up to 25 degrees. */
function blades(R: number, H: number, rng: () => number): PlantPart[] {
  const n = wholeBetween(rng, 7, 11);
  const parts: PlantPart[] = [];
  for (let i = 0; i < n; i++) {
    const baseDist = rng() * 0.25 * R;
    const baseAngle = rng() * TAU;
    const length = between(rng, 0.75, 1) * H;
    // The tip may not leave the footprint: lean at most so that its sideways travel stays within 70% of R.
    const maxLean = Math.asin(Math.min(1, (0.7 * R) / Math.max(length, 1e-9)));
    const lean = Math.min(between(rng, 0, (25 * Math.PI) / 180), maxLean);
    parts.push({
      kind: 'blade',
      x: Math.cos(baseAngle) * baseDist,
      z: Math.sin(baseAngle) * baseDist,
      y: 0,
      rx: length,
      ry: 0.08 * R,
      yawDeg: ((i / n) * 360 + between(rng, -15, 15) + 360) % 360,
      tiltDeg: deg(lean),
    });
  }
  return parts;
}

/** One low, irregular mat with 8 to 12 outline points between 70% and 100% of the radius. */
function mat(R: number, H: number, rng: () => number): PlantPart[] {
  const n = wholeBetween(rng, 8, 12);
  const outline = Array.from({ length: n }, (_, k) => {
    const a = (k / n) * TAU;
    const r = between(rng, 0.7, 1) * R;
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  });
  return [{ kind: 'mat', x: 0, z: 0, y: 0, rx: R, ry: Math.min(H, 0.15) * between(rng, 0.5, 1), yawDeg: 0, tiltDeg: 0, outline }];
}

/** 6 to 9 arching fronds that rise to about 80% of the height and reach out to the edge. */
function fronds(R: number, H: number, rng: () => number): PlantPart[] {
  const n = wholeBetween(rng, 6, 9);
  const parts: PlantPart[] = [];
  for (let i = 0; i < n; i++) {
    const baseDist = rng() * 0.1 * R;
    const baseAngle = rng() * TAU;
    parts.push({
      kind: 'frond',
      x: Math.cos(baseAngle) * baseDist,
      z: Math.sin(baseAngle) * baseDist,
      y: 0.05 * H,
      rx: between(rng, 0.75, 1) * R - baseDist,
      ry: between(rng, 0.55, 0.75) * H,
      yawDeg: ((i / n) * 360 + between(rng, -15, 15) + 360) % 360,
      tiltDeg: 0,
    });
  }
  return parts;
}

/**
 * The parts of a plant for its form. `spread` is the footprint diameter and `height` the height,
 * both in metres. Returns [] when either is not a positive number. At most MAX_PLANT_PARTS parts.
 */
export function plantParts(form: SymbolForm, spread: number, height: number, seed: number): PlantPart[] {
  if (!(Number.isFinite(spread) && spread > 0 && Number.isFinite(height) && height > 0)) return [];
  const R = spread / 2;
  const rng = rngFrom(seed);
  switch (form) {
    case 'canopy':
      return cluster(R, height, rng);
    case 'flowering': {
      const c = cluster(R, height, rng);
      return [...c, ...flowerDots(c, rng)];
    }
    case 'herb':
      return mounds(R, height, rng);
    case 'strappy':
      return blades(R, height, rng);
    case 'groundcover':
      return mat(R, height, rng);
    case 'fern':
      return fronds(R, height, rng);
  }
}
