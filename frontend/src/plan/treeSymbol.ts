// Top-down tree symbols for the plan view (requirements 17.3, 17.4). Pure geometry: no React.
// Every path is centred on (0, 0) and measured in screen pixels, with y pointing down the screen.
// "Top-left" means negative x and negative y. `r` is the canopy radius in pixels.
import type { Tree } from '../api/types';

export interface TreeSymbol {
  shadow: string;
  outline: string;
  canopy: string;
  sunlit: string;
  branches: string;
  highlights: string;
  /** Palm only: one leaf-shaped path per frond. */
  fronds: string[];
  /** Conifer only: nested pointed layers, outermost first. */
  layers: string[];
}

const f = (n: number): string => String(Math.round(n * 100) / 100);

function circle(cx: number, cy: number, r: number): string {
  return `M ${f(cx - r)} ${f(cy)} a ${f(r)} ${f(r)} 0 1 0 ${f(2 * r)} 0 a ${f(r)} ${f(r)} 0 1 0 ${f(-2 * r)} 0 Z`;
}

/** A round outline made of `n` outward bumps; its widest extent is close to `r`. */
function scallop(r: number, n: number): string {
  const rho = r * 0.87;
  const half = rho * Math.sin(Math.PI / n);
  const arc = f(half * 1.15);
  const pt = (i: number): string => {
    const a = (2 * Math.PI * i) / n;
    return `${f(rho * Math.cos(a))} ${f(rho * Math.sin(a))}`;
  };
  let d = `M ${pt(0)}`;
  for (let i = 1; i <= n; i++) d += ` A ${arc} ${arc} 0 0 1 ${pt(i % n)}`;
  return `${d} Z`;
}

/** A pointed star outline with `n` points. */
function star(rOut: number, rIn: number, n: number, rotation = 0): string {
  let d = '';
  for (let i = 0; i < n * 2; i++) {
    const a = rotation + (Math.PI * i) / n;
    const rr = i % 2 === 0 ? rOut : rIn;
    d += `${i === 0 ? 'M' : 'L'} ${f(rr * Math.cos(a))} ${f(rr * Math.sin(a))} `;
  }
  return `${d}Z`;
}

/** A leaf-shaped frond from the centre out to length `len` at angle `a`. */
function leaf(a: number, len: number): string {
  const c = (da: number): string =>
    `${f(len * 0.55 * Math.cos(a + da))} ${f(len * 0.55 * Math.sin(a + da))}`;
  return `M 0 0 Q ${c(-0.4)} ${f(len * Math.cos(a))} ${f(len * Math.sin(a))} Q ${c(0.4)} 0 0 Z`;
}

function dots(points: Array<[number, number]>, radius: number): string {
  return points.map(([x, y]) => circle(x, y, radius)).join(' ');
}

function spokes(angles: number[], len: number): string {
  return angles.map((a) => `M 0 0 L ${f(len * Math.cos(a))} ${f(len * Math.sin(a))}`).join(' ');
}

export function treeSymbol(kind: Tree['kind'], r: number): TreeSymbol {
  const dotR = Math.max(0.8, r * 0.04);
  const empty = { fronds: [] as string[], layers: [] as string[] };
  if (kind === 'palm') {
    const angles = Array.from({ length: 8 }, (_, i) => (Math.PI * i) / 4);
    const tipDots = angles.map((a): [number, number] => [0.62 * r * Math.cos(a), 0.62 * r * Math.sin(a)]);
    return {
      shadow: circle(0, 0, r),
      outline: angles.map((a) => leaf(a, r)).join(' '),
      canopy: circle(0, 0, r * 0.16),
      sunlit: [(5 * Math.PI) / 4, Math.PI, (3 * Math.PI) / 2].map((a) => leaf(a, r * 0.62)).join(' '),
      branches: spokes(angles, r * 0.85),
      highlights: dots(tipDots, dotR),
      fronds: angles.map((a) => leaf(a, r * 0.9)),
      layers: [],
    };
  }
  if (kind === 'conifer') {
    const spokeAngles = Array.from({ length: 6 }, (_, i) => (Math.PI * i) / 3 + 0.2);
    return {
      shadow: circle(0, 0, r),
      outline: star(r, r * 0.78, 14),
      canopy: star(r * 0.9, r * 0.7, 14),
      sunlit: circle(-0.3 * r, -0.3 * r, r * 0.3),
      branches: spokes(spokeAngles, r * 0.7),
      highlights: dots([[-0.4 * r, -0.2 * r], [-0.15 * r, -0.45 * r], [0.2 * r, 0.1 * r]], dotR),
      fronds: [],
      layers: [star(r * 0.75, r * 0.55, 12, 0.13), star(r * 0.5, r * 0.36, 10, 0.26), star(r * 0.26, r * 0.18, 8, 0.39)],
    };
  }
  const angles = Array.from({ length: 5 }, (_, i) => (2 * Math.PI * i) / 5 + 0.3);
  return {
    shadow: circle(0, 0, r),
    outline: scallop(r, 12),
    canopy: scallop(r * 0.86, 12),
    sunlit: circle(-0.28 * r, -0.28 * r, r * 0.42),
    branches: spokes(angles, r * 0.65),
    highlights: dots(
      [[-0.35 * r, -0.3 * r], [-0.1 * r, -0.5 * r], [0.3 * r, 0.2 * r], [0.1 * r, 0.45 * r], [-0.45 * r, 0.1 * r]],
      dotR,
    ),
    ...empty,
  };
}
