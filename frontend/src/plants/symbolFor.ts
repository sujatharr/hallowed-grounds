// Pure plant symbol generator. No React, DOM or theme access.
// Paths are in a local frame in metres, origin at the plant centre.
// Path syntax: only M, L, Q and Z commands. Every sub-path starts with M.
// Every point, including Q control points, lies within spread / 2 of the origin.

export type SymbolStyle = 'canopy' | 'flowering_canopy' | 'leaf_cluster' | 'stipple_patch' | 'fronds';

export interface PlantSymbol {
  /** Outline path. Scalloped canopy, leaf shapes, patch outline or fronds. */
  body: string;
  /** Darker core. Empty when the style has none. */
  centre: string;
  /** Flower dots or stipple dots. Empty when the style has none. */
  detail: string;
}

const STYLE_BY_CATEGORY: Readonly<Record<string, SymbolStyle>> = {
  shrub: 'canopy',
  fruit: 'canopy',
  native: 'canopy',
  flowering: 'flowering_canopy',
  herb: 'leaf_cluster',
  vegetable: 'leaf_cluster',
  groundcover: 'stipple_patch',
  shade: 'fronds',
};

export function styleFor(category: string): SymbolStyle {
  return Object.prototype.hasOwnProperty.call(STYLE_BY_CATEGORY, category)
    ? STYLE_BY_CATEGORY[category]
    : 'canopy';
}

// --- seeded PRNG -----------------------------------------------------------

function hashString(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Rand = () => number;

const between = (rand: Rand, lo: number, hi: number): number => lo + (hi - lo) * rand();
const intBetween = (rand: Rand, lo: number, hi: number): number =>
  lo + Math.floor(rand() * (hi - lo + 1));

// --- path building ---------------------------------------------------------

type Pt = readonly [number, number];

function makeFormatter(radius: number): (p: Pt) => string {
  // Enough decimals that rounding is far smaller than the 2% safety margin.
  const digits = Math.min(100, Math.max(0, Math.ceil(-Math.log10(radius)) + 5));
  const fmt = (n: number): string => (Math.abs(n) < 1e21 ? n.toFixed(digits) : String(n));
  return (p) => `${fmt(p[0])} ${fmt(p[1])}`;
}

const polar = (angle: number, r: number): Pt => [Math.cos(angle) * r, Math.sin(angle) * r];

/** Small closed hexagon used as a dot. */
function dotPath(fmt: (p: Pt) => string, centre: Pt, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    pts.push(fmt([centre[0] + Math.cos(a) * r, centre[1] + Math.sin(a) * r]));
  }
  return `M${pts.join('L')}Z`;
}

/** A leaf or frond from the origin, pointing along `angle`, of the given length. */
function leafPath(fmt: (p: Pt) => string, angle: number, length: number, width: number): string {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const at = (along: number, across: number): Pt => [
    cos * along - sin * across,
    sin * along + cos * across,
  ];
  const tip = at(length, 0);
  const left = at(length * 0.5, width * 2);
  const right = at(length * 0.5, -width * 2);
  return `M${fmt([0, 0])}Q${fmt(left)} ${fmt(tip)}Q${fmt(right)} ${fmt([0, 0])}Z`;
}

function scallopedCanopy(rand: Rand, R: number, fmt: (p: Pt) => string): string {
  const lobes = intBetween(rand, 7, 11);
  const rotation = between(rand, 0, Math.PI * 2);
  const step = (Math.PI * 2) / lobes;
  const verts: Pt[] = [];
  const ctrls: Pt[] = [];
  for (let i = 0; i < lobes; i++) {
    verts.push(polar(rotation + step * i, R * between(rand, 0.72, 0.84)));
    ctrls.push(polar(rotation + step * (i + 0.5), R * between(rand, 0.9, 0.98)));
  }
  let d = `M${fmt(verts[0])}`;
  for (let i = 0; i < lobes; i++) {
    d += `Q${fmt(ctrls[i])} ${fmt(verts[(i + 1) % lobes])}`;
  }
  return `${d}Z`;
}

function centrePath(rand: Rand, R: number, fmt: (p: Pt) => string): string {
  const r = R * between(rand, 0.25, 0.4);
  const c: Pt = [between(rand, -0.1, 0.1) * R, between(rand, -0.1, 0.1) * R];
  return dotPath(fmt, c, r);
}

function scatterDots(rand: Rand, R: number, fmt: (p: Pt) => string, count: number, maxReach: number): string {
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const dr = R * between(rand, 0.05, 0.1);
    const reach = Math.max(0, R * maxReach - dr);
    const p = polar(between(rand, 0, Math.PI * 2), reach * Math.sqrt(rand()));
    parts.push(dotPath(fmt, p, dr));
  }
  return parts.join('');
}

function radiating(rand: Rand, R: number, fmt: (p: Pt) => string, count: number, minLen: number): string {
  const rotation = between(rand, 0, Math.PI * 2);
  const step = (Math.PI * 2) / count;
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const angle = rotation + step * i + between(rand, -0.25, 0.25) * step;
    const length = R * between(rand, minLen, 0.98);
    parts.push(leafPath(fmt, angle, length, length * between(rand, 0.1, 0.16)));
  }
  return parts.join('');
}

function stipplePatch(rand: Rand, R: number, fmt: (p: Pt) => string): string {
  const n = intBetween(rand, 9, 13);
  const rotation = between(rand, 0, Math.PI * 2);
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    pts.push(fmt(polar(rotation + ((Math.PI * 2) / n) * i, R * between(rand, 0.6, 0.95))));
  }
  return `M${pts.join('L')}Z`;
}

// --- public ----------------------------------------------------------------

const EMPTY: PlantSymbol = { body: '', centre: '', detail: '' };

export function symbolFor(category: string, spread: number, seed: string): PlantSymbol {
  if (typeof spread !== 'number' || !Number.isFinite(spread) || spread <= 0) return { ...EMPTY };
  // 2% safety margin so rounding never pushes a point past spread / 2.
  const R = (spread / 2) * 0.98;
  if (!Number.isFinite(R) || R <= 0) return { ...EMPTY };

  const rand = mulberry32(hashString(String(seed)));
  const fmt = makeFormatter(R);

  switch (styleFor(category)) {
    case 'flowering_canopy':
      return {
        body: scallopedCanopy(rand, R, fmt),
        centre: centrePath(rand, R, fmt),
        detail: scatterDots(rand, R, fmt, intBetween(rand, 4, 7), 0.8),
      };
    case 'leaf_cluster':
      return { body: radiating(rand, R, fmt, intBetween(rand, 3, 5), 0.6), centre: '', detail: '' };
    case 'stipple_patch':
      return {
        body: stipplePatch(rand, R, fmt),
        centre: '',
        detail: scatterDots(rand, R, fmt, intBetween(rand, 9, 14), 0.85),
      };
    case 'fronds':
      return { body: radiating(rand, R, fmt, intBetween(rand, 5, 8), 0.7), centre: '', detail: '' };
    case 'canopy':
    default:
      return { body: scallopedCanopy(rand, R, fmt), centre: centrePath(rand, R, fmt), detail: '' };
  }
}
