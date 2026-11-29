// Pure plant symbol generator. No React, DOM or theme access.
// Paths are in a local frame in metres, origin at the plant centre.
// x increases to the right of the page and y increases down the page (no compass maths here).
// Path syntax: only M, L, Q and Z commands. Every sub-path starts with M.
// Every point, including Q control points, lies within spread / 2 of the origin.

import type { Form } from '../api/types';

export type SymbolForm = Form;

export const SYMBOL_FORMS: readonly SymbolForm[] = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'];

export interface PlantSymbol {
  /** Dark outline. Also the drop shadow shape. */
  outline: string;
  /** Mid-green body inside the outline. */
  canopy: string;
  /** Lighter patch toward the top-left of the page. */
  sunlit: string;
  /** Thin branch or vein lines from the centre. */
  branches: string;
  /** Small highlight dots (flowers for the flowering form). */
  highlights: string;
}

/** Centre of the sunlit patch as a fraction of the radius, in the local frame. Negative x and y is top-left of the page. */
export const SUNLIT_OFFSET: readonly [number, number] = [-0.22, -0.22];

const FORM_BY_CATEGORY: Readonly<Record<string, SymbolForm>> = {
  shrub: 'canopy',
  fruit: 'canopy',
  native: 'canopy',
  flowering: 'flowering',
  herb: 'herb',
  vegetable: 'herb',
  groundcover: 'groundcover',
  shade: 'fern',
};

const isForm = (v: unknown): v is SymbolForm => typeof v === 'string' && (SYMBOL_FORMS as readonly string[]).includes(v);

/** The symbol form for a plant: its own `form` if valid, otherwise a mapping from its category, otherwise canopy. */
export function formFor(form: string | undefined, category: string | undefined): SymbolForm {
  if (isForm(form)) return form;
  if (typeof category === 'string' && Object.prototype.hasOwnProperty.call(FORM_BY_CATEGORY, category)) {
    return FORM_BY_CATEGORY[category];
  }
  return 'canopy';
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
type Fmt = (p: Pt) => string;

function makeFormatter(radius: number): Fmt {
  // Enough decimals that rounding is far smaller than the 2% safety margin.
  const digits = Math.min(100, Math.max(0, Math.ceil(-Math.log10(radius)) + 5));
  const fmt = (n: number): string => (Math.abs(n) < 1e21 ? n.toFixed(digits) : String(n));
  return (p) => `${fmt(p[0])} ${fmt(p[1])}`;
}

const polar = (angle: number, r: number): Pt => [Math.cos(angle) * r, Math.sin(angle) * r];

/** Small closed hexagon used as a dot. */
function dotPath(fmt: Fmt, centre: Pt, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i;
    pts.push(fmt([centre[0] + Math.cos(a) * r, centre[1] + Math.sin(a) * r]));
  }
  return `M${pts.join('L')}Z`;
}

/** A leaf or frond from the origin, pointing along `angle`, of the given length. */
function leafPath(fmt: Fmt, angle: number, length: number, width: number): string {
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

/** A straight line from `from` to `to`. */
const linePath = (fmt: Fmt, from: Pt, to: Pt): string => `M${fmt(from)}L${fmt(to)}`;

function scallopedCanopy(rand: Rand, R: number, fmt: Fmt): string {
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

/** Small rounded patch centred on the fixed sunlit offset. Its mean point stays at that centre. */
function sunlitPatch(rand: Rand, R: number, fmt: Fmt): string {
  const centre: Pt = [SUNLIT_OFFSET[0] * R, SUNLIT_OFFSET[1] * R];
  const r = R * 0.3;
  const n = 8;
  const rotation = between(rand, 0, Math.PI * 2);
  const step = (Math.PI * 2) / n;
  const at = (angle: number, rad: number): Pt => [centre[0] + Math.cos(angle) * rad, centre[1] + Math.sin(angle) * rad];
  const verts: Pt[] = [];
  const ctrls: Pt[] = [];
  for (let i = 0; i < n; i++) {
    verts.push(at(rotation + step * i, r * between(rand, 0.85, 1)));
    ctrls.push(at(rotation + step * (i + 0.5), r * between(rand, 1.05, 1.2)));
  }
  let d = `M${fmt(verts[0])}`;
  for (let i = 0; i < n; i++) d += `Q${fmt(ctrls[i])} ${fmt(verts[(i + 1) % n])}`;
  return `${d}Z`;
}

function scatterDots(rand: Rand, R: number, fmt: Fmt, count: number, maxReach: number, dotScale = 1): string {
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const dr = R * between(rand, 0.05, 0.1) * dotScale;
    const reach = Math.max(0, R * maxReach - dr);
    const p = polar(between(rand, 0, Math.PI * 2), reach * Math.sqrt(rand()));
    parts.push(dotPath(fmt, p, dr));
  }
  return parts.join('');
}

/** Thin lines from the centre at random angles. */
function branchLines(rand: Rand, R: number, fmt: Fmt, count: number): string {
  const rotation = between(rand, 0, Math.PI * 2);
  const step = (Math.PI * 2) / count;
  const parts: string[] = [];
  for (let i = 0; i < count; i++) {
    const angle = rotation + step * i + between(rand, -0.3, 0.3) * step;
    parts.push(linePath(fmt, [0, 0], polar(angle, R * between(rand, 0.45, 0.7))));
  }
  return parts.join('');
}

function stipplePatch(rand: Rand, R: number, fmt: Fmt): string {
  const n = intBetween(rand, 9, 13);
  const rotation = between(rand, 0, Math.PI * 2);
  const pts: string[] = [];
  for (let i = 0; i < n; i++) {
    pts.push(fmt(polar(rotation + ((Math.PI * 2) / n) * i, R * between(rand, 0.6, 0.95))));
  }
  return `M${pts.join('L')}Z`;
}

// --- leaf-based forms (herb, strappy, fern) --------------------------------

interface Leaf {
  angle: number;
  length: number;
  /** Half-width of the leaf as a fraction of its length. */
  widthRatio: number;
}

/** Leaves spread evenly round the full circle. */
function radiatingLeaves(rand: Rand, R: number, count: number, minLen: number): Leaf[] {
  const rotation = between(rand, 0, Math.PI * 2);
  const step = (Math.PI * 2) / count;
  const leaves: Leaf[] = [];
  for (let i = 0; i < count; i++) {
    leaves.push({
      angle: rotation + step * i + between(rand, -0.25, 0.25) * step,
      length: R * between(rand, minLen, 0.98),
      widthRatio: between(rand, 0.1, 0.16),
    });
  }
  return leaves;
}

/** Narrow blades fanned over about 140 degrees, opening toward the top of the page (negative y). */
function fanLeaves(rand: Rand, R: number, count: number): Leaf[] {
  const arc = (140 * Math.PI) / 180;
  const start = -Math.PI / 2 - arc / 2;
  const step = arc / (count - 1);
  const leaves: Leaf[] = [];
  for (let i = 0; i < count; i++) {
    leaves.push({
      angle: start + step * i + between(rand, -0.15, 0.15) * step,
      length: R * between(rand, 0.72, 0.98),
      widthRatio: between(rand, 0.035, 0.055),
    });
  }
  return leaves;
}

const leavesPath = (fmt: Fmt, leaves: Leaf[], scale: number): string =>
  leaves.map((l) => leafPath(fmt, l.angle, l.length * scale, l.length * scale * l.widthRatio)).join('');

const midribs = (fmt: Fmt, leaves: Leaf[], along: number): string =>
  leaves.map((l) => linePath(fmt, [0, 0], polar(l.angle, l.length * along))).join('');

/** Midrib plus two pairs of short side lines on every frond. */
function frondVeins(fmt: Fmt, leaves: Leaf[]): string {
  const parts: string[] = [];
  for (const l of leaves) {
    parts.push(linePath(fmt, [0, 0], polar(l.angle, l.length * 0.85)));
    for (const t of [0.4, 0.65]) {
      const base = polar(l.angle, l.length * t);
      const side = l.length * 0.12;
      for (const sign of [-1, 1]) {
        const a = l.angle + sign * 0.9;
        parts.push(linePath(fmt, base, [base[0] + Math.cos(a) * side, base[1] + Math.sin(a) * side]));
      }
    }
  }
  return parts.join('');
}

/** Dots part way along each leaf. */
function leafDots(rand: Rand, R: number, fmt: Fmt, leaves: Leaf[]): string {
  return leaves
    .map((l) => dotPath(fmt, polar(l.angle, l.length * between(rand, 0.55, 0.75)), R * between(rand, 0.03, 0.05)))
    .join('');
}

// --- public ----------------------------------------------------------------

const EMPTY: PlantSymbol = { outline: '', canopy: '', sunlit: '', branches: '', highlights: '' };

export function symbolFor(form: SymbolForm, spread: number, seed: string): PlantSymbol {
  if (typeof spread !== 'number' || !Number.isFinite(spread) || spread <= 0) return { ...EMPTY };
  // 2% safety margin so rounding never pushes a point past spread / 2.
  const R = (spread / 2) * 0.98;
  if (!Number.isFinite(R) || R <= 0) return { ...EMPTY };

  const rand = mulberry32(hashString(String(seed)));
  const fmt = makeFormatter(R);

  switch (form) {
    case 'flowering':
      return {
        outline: scallopedCanopy(rand, R, fmt),
        canopy: scallopedCanopy(rand, R * 0.8, fmt),
        sunlit: sunlitPatch(rand, R, fmt),
        branches: branchLines(rand, R, fmt, intBetween(rand, 3, 5)),
        highlights: scatterDots(rand, R, fmt, intBetween(rand, 6, 9), 0.8, 1.3),
      };
    case 'herb': {
      const leaves = radiatingLeaves(rand, R, intBetween(rand, 3, 5), 0.6);
      return {
        outline: leavesPath(fmt, leaves, 1),
        canopy: leavesPath(fmt, leaves, 0.7),
        sunlit: sunlitPatch(rand, R, fmt),
        branches: midribs(fmt, leaves, 0.8),
        highlights: leafDots(rand, R, fmt, leaves),
      };
    }
    case 'strappy': {
      const leaves = fanLeaves(rand, R, intBetween(rand, 6, 9));
      return {
        outline: leavesPath(fmt, leaves, 1),
        canopy: leavesPath(fmt, leaves, 0.75),
        sunlit: sunlitPatch(rand, R, fmt),
        branches: midribs(fmt, leaves, 0.85),
        highlights: leafDots(rand, R, fmt, leaves),
      };
    }
    case 'groundcover':
      return {
        outline: stipplePatch(rand, R, fmt),
        canopy: stipplePatch(rand, R * 0.75, fmt),
        sunlit: sunlitPatch(rand, R, fmt),
        branches: branchLines(rand, R, fmt, intBetween(rand, 3, 4)),
        highlights: scatterDots(rand, R, fmt, intBetween(rand, 9, 14), 0.85),
      };
    case 'fern': {
      const leaves = radiatingLeaves(rand, R, intBetween(rand, 5, 8), 0.7);
      return {
        outline: leavesPath(fmt, leaves, 1),
        canopy: leavesPath(fmt, leaves, 0.7),
        sunlit: sunlitPatch(rand, R, fmt),
        branches: frondVeins(fmt, leaves),
        highlights: leafDots(rand, R, fmt, leaves),
      };
    }
    case 'canopy':
    default:
      return {
        outline: scallopedCanopy(rand, R, fmt),
        canopy: scallopedCanopy(rand, R * 0.8, fmt),
        sunlit: sunlitPatch(rand, R, fmt),
        branches: branchLines(rand, R, fmt, intBetween(rand, 3, 5)),
        highlights: scatterDots(rand, R, fmt, intBetween(rand, 3, 5), 0.7),
      };
  }
}
