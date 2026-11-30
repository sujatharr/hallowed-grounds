import { arrangeBed } from './arrangeBed.js';
import type { Design, Point } from './types.js';

/** Share of a bed's area that the plants' circles may cover at a natural fullness. */
export const NATURAL_FILL = 0.7;
/** No plant is recommended in a larger group than this, however big the bed is. */
export const MAX_RECOMMENDED = 24;

/** Area of a polygon in square metres (shoelace formula). */
export function polygonArea(ring: Point[]): number {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!;
    const [x2, y2] = ring[(i + 1) % ring.length]!;
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s / 2);
}

/** True when `arrangeBed` accepts `count` plants of this spread in the polygon. */
function fitsInBed(polygon: Point[], spread: number, count: number, southVector: Point): boolean {
  const design: Design = {
    id: 'fit',
    name: 'fit',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: polygon,
    structures: [],
    beds: [{ id: 'bed', name: 'bed', polygon, surface: 'mulch' }],
    plantPlacements: Array.from({ length: count }, (_, i) => ({
      id: `p${i}`,
      plantId: 'plant',
      bedId: 'bed',
      position: [0, 0] as Point,
      spread,
    })),
  };
  // All plants are the same species, so their height does not change how many fit.
  return arrangeBed(design, 'bed', { plant: 1 }, southVector, false).ok;
}

/**
 * How many plants of this spread to put in a bed at a natural fullness. It uses the real
 * `arrangeBed` fit rule, so `arrangeBed` accepts that many plants. The count is the largest whole
 * number of at most MAX_RECOMMENDED, and at most NATURAL_FILL of the bed's area, that fits. It is
 * never below 1. (A plant that does not fit even once cannot be suggested for the bed anyway.)
 */
export function recommendedCount(polygon: Point[], spread: number, southVector: Point): number {
  if (!(spread > 0) || polygon.length < 3) return 1;
  // The answer depends only on these inputs, so repeated questions are answered from a small cache.
  const key = `${JSON.stringify(polygon)}|${spread}|${southVector[0]},${southVector[1]}`;
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  const n = searchCount(polygon, spread, southVector);
  if (cache.size >= CACHE_LIMIT) cache.clear();
  cache.set(key, n);
  return n;
}

const CACHE_LIMIT = 4000;
const cache = new Map<string, number>();

function searchCount(polygon: Point[], spread: number, southVector: Point): number {
  const plantArea = Math.PI * (spread / 2) ** 2;
  const bound = Math.floor((NATURAL_FILL * polygonArea(polygon)) / plantArea);
  const upper = Math.max(1, Math.min(MAX_RECOMMENDED, bound));
  if (upper === 1) return 1;
  // The greedy fit is close to monotone in the count, so search for the edge, then check it.
  let lo = 1;
  let hi = upper;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fitsInBed(polygon, spread, mid, southVector)) lo = mid;
    else hi = mid - 1;
  }
  let n = lo;
  while (n > 1 && !fitsInBed(polygon, spread, n, southVector)) n -= 1;
  return n;
}
