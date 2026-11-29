import type { Point } from './types.js';
import { compassToPage } from './sun/pageDirection.js';

export type AlongSide = 'north' | 'south' | 'east' | 'west';
export type AlongPosition = 'centre' | 'start' | 'end';
export type PageEdge = 'top' | 'right' | 'bottom' | 'left';

export interface AlongInput {
  width: number;
  depth: number;
  along: AlongSide;
  position?: AlongPosition;
}

export type AlongResult =
  | { ok: true; polygon: Point[]; edge: PageEdge; position: AlongPosition; approximate: boolean }
  | { ok: false; message: string };

const BEARING: Record<AlongSide, number> = { north: 0, east: 90, south: 180, west: 270 };
const EDGES: PageEdge[] = ['top', 'right', 'bottom', 'left'];
const EPS = 1e-9;

/**
 * Returns the rectangle for a bed placed along one compass side of the lot.
 * The compass side is turned into a page edge with `compassToPage`, snapped to the nearest edge.
 * The bed's longer dimension runs parallel to the edge, and the bed touches the edge.
 * Structures and other beds are not checked here.
 */
export function alongBedRect(lotBoundary: Point[], northAngle: number, input: AlongInput): AlongResult {
  if (lotBoundary.length === 0) return { ok: false, message: 'The lot has no boundary.' };
  const position: AlongPosition = input.position ?? 'centre';

  const pageDeg = compassToPage(BEARING[input.along], northAngle);
  const approximate = pageDeg % 90 !== 0;
  const edge = EDGES[Math.round(pageDeg / 90) % 4]!;

  const xs = lotBoundary.map((p) => p[0]);
  const ys = lotBoundary.map((p) => p[1]);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);

  const horizontal = edge === 'top' || edge === 'bottom';
  const long = Math.max(input.width, input.depth);
  const short = Math.min(input.width, input.depth);
  const edgeLen = horizontal ? x1 - x0 : y1 - y0;
  const across = horizontal ? y1 - y0 : x1 - x0;

  if (long > edgeLen + EPS || short > across + EPS) {
    return {
      ok: false,
      message: `A ${input.width} x ${input.depth} m bed does not fit along the ${input.along} side (${edge} edge of the page), which is ${round(edgeLen)} m long and ${round(across)} m deep.`,
    };
  }

  const lo = horizontal ? x0 : y0;
  const slack = edgeLen - long;
  const start = position === 'start' ? lo : position === 'end' ? lo + slack : lo + slack / 2;
  const end = start + long;

  let rx0: number, rx1: number, ry0: number, ry1: number;
  if (horizontal) {
    rx0 = start;
    rx1 = end;
    if (edge === 'top') {
      ry1 = y1;
      ry0 = y1 - short;
    } else {
      ry0 = y0;
      ry1 = y0 + short;
    }
  } else {
    ry0 = start;
    ry1 = end;
    if (edge === 'right') {
      rx1 = x1;
      rx0 = x1 - short;
    } else {
      rx0 = x0;
      rx1 = x0 + short;
    }
  }

  return {
    ok: true,
    polygon: [
      [rx0, ry0],
      [rx1, ry0],
      [rx1, ry1],
      [rx0, ry1],
    ],
    edge,
    position,
    approximate,
  };
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}
