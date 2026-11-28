import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_HEIGHTS, resolveHeight } from '../structureHeight.js';
import { ENCLOSURE_TYPES, OBSTACLE_TYPES, isEnclosureType } from '../types.js';
import type { Point, StructureType } from '../types.js';
import { compassToPage } from './pageDirection.js';
import { MAX_SHADOW_LENGTH_M, shadowPolygon } from './shadow.js';
import type { SunSample } from './sunPosition.js';

const EPS = 1e-6;
const RUNS = 150;

// ---- generators -------------------------------------------------------------

/** Axis-aligned rectangle, counter-clockwise. */
const rectArb: fc.Arbitrary<Point[]> = fc
  .record({
    x: fc.double({ min: 0, max: 50, noNaN: true }),
    y: fc.double({ min: 0, max: 50, noNaN: true }),
    w: fc.double({ min: 0.5, max: 20, noNaN: true }),
    h: fc.double({ min: 0.5, max: 20, noNaN: true }),
  })
  .map(({ x, y, w, h }) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as Point[]);

const upSampleArb: fc.Arbitrary<SunSample> = fc.record({
  minutesFromMidnight: fc.constant(720),
  altitudeDeg: fc.double({ min: 1, max: 90, noNaN: true }),
  azimuthDeg: fc.double({ min: 0, max: 360, noNaN: true, maxExcluded: true }),
  sunUp: fc.constant(true),
});

const lowSampleArb: fc.Arbitrary<SunSample> = fc.record({
  minutesFromMidnight: fc.constant(360),
  altitudeDeg: fc.double({ min: 0.001, max: 0.999, noNaN: true }),
  azimuthDeg: fc.double({ min: 0, max: 360, noNaN: true, maxExcluded: true }),
  sunUp: fc.constant(true),
});

const northArb = fc.integer({ min: 0, max: 359 });
const heightArb = fc.double({ min: 0.1, max: 30, noNaN: true });

// ---- geometry helpers -------------------------------------------------------

function distToSegment(p: Point, a: Point, b: Point): number {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const len2 = abx * abx + aby * aby;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * abx + (p[1] - a[1]) * aby) / len2));
  return Math.hypot(p[0] - (a[0] + t * abx), p[1] - (a[1] + t * aby));
}

function distToBoundary(p: Point, poly: Point[]): number {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    best = Math.min(best, distToSegment(p, poly[i]!, poly[(i + 1) % poly.length]!));
  }
  return best;
}

function insideOrOn(p: Point, poly: Point[]): boolean {
  if (distToBoundary(p, poly) <= EPS) return true;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Distance from a point to a filled convex polygon (0 when inside). */
function distToFilled(p: Point, poly: Point[]): number {
  return insideOrOn(p, poly) ? 0 : distToBoundary(p, poly);
}

function centroid(poly: Point[]): Point {
  const n = poly.length;
  return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
}

/** Unit page vector pointing from the structure toward the sun. */
function sunVector(sample: SunSample, northAngle: number): Point {
  const rad = (compassToPage(sample.azimuthDeg, northAngle) * Math.PI) / 180;
  return [Math.sin(rad), Math.cos(rad)];
}

const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];

// ---- properties -------------------------------------------------------------

describe('shadowPolygon', () => {
  // Feature: plants-and-sun, Property 16: Effective_Height, not stored height, drives shadow length
  // **Validates: Requirements 5.2**
  it('a structure without stored height shadows the same as one storing the type default', () => {
    const typeArb = fc.constantFrom(...(Object.keys(DEFAULT_HEIGHTS) as StructureType[]));
    fc.assert(
      fc.property(typeArb, rectArb, upSampleArb, northArb, (type, poly, sample, north) => {
        const unset = shadowPolygon(poly, resolveHeight({ type }), sample, north);
        const stored = shadowPolygon(poly, resolveHeight({ type, height: DEFAULT_HEIGHTS[type] }), sample, north);
        expect(unset).toEqual(stored);
      }),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 17: Shadows vanish when the sun is down or the structure is flat
  // **Validates: Requirements 5.3, 5.4**
  it('is empty when the sun is down or the effective height is 0', () => {
    fc.assert(
      fc.property(
        rectArb,
        upSampleArb,
        northArb,
        heightArb,
        fc.double({ min: -90, max: 0, noNaN: true }),
        (poly, sample, north, height, downAlt) => {
          const down: SunSample = { ...sample, altitudeDeg: downAlt, sunUp: false };
          expect(shadowPolygon(poly, height, down, north)).toEqual([]);
          expect(shadowPolygon(poly, 0, sample, north)).toEqual([]);
          // A structure with the flat default height (patio, path) also casts nothing.
          expect(shadowPolygon(poly, resolveHeight({ type: 'patio' }), sample, north)).toEqual([]);
        },
      ),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 18: Low-altitude shadows are capped at 200 metres
  // **Validates: Requirements 5.5**
  it('never projects further than 200 m when the sun is below 1 degree', () => {
    fc.assert(
      fc.property(rectArb, lowSampleArb, northArb, heightArb, (poly, sample, north, height) => {
        const shadow = shadowPolygon(poly, height, sample, north);
        expect(shadow.length).toBeGreaterThanOrEqual(3);
        for (const v of shadow) {
          expect(distToFilled(v, poly)).toBeLessThanOrEqual(MAX_SHADOW_LENGTH_M + EPS);
        }
      }),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 19: Enclosures cast no shadow
  // shadowPolygon itself does not know the type: "Enclosures are skipped by the caller"
  // (src/sun/shadow.ts). The caller, sunHours.ts (task 3.9), does not exist yet, so this
  // tests the caller contract with the codebase's own isEnclosureType: every enclosure
  // type is classified as one, no obstacle type is, and a caller that skips enclosures
  // yields an empty shadow for them at any height and sun sample while obstacles with
  // height still cast one. Re-test through sunHours once it lands.
  // **Validates: Requirements 5.6**
  it('enclosure types are skipped by the caller contract and cast no shadow', () => {
    for (const t of ENCLOSURE_TYPES) expect(isEnclosureType(t)).toBe(true);
    for (const t of OBSTACLE_TYPES) expect(isEnclosureType(t)).toBe(false);

    const callerShadow = (type: StructureType, poly: Point[], height: number, s: SunSample, north: number) =>
      isEnclosureType(type) ? [] : shadowPolygon(poly, height, s, north);

    fc.assert(
      fc.property(
        fc.constantFrom(...ENCLOSURE_TYPES),
        rectArb,
        upSampleArb,
        northArb,
        heightArb,
        (type, poly, sample, north, height) => {
          expect(callerShadow(type, poly, height, sample, north)).toEqual([]);
          expect(callerShadow('house', poly, height, sample, north).length).toBeGreaterThanOrEqual(3);
        },
      ),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 20: A structure's own polygon lies within its shadow
  // **Validates: Requirements 5.7**
  it('every vertex of the structure polygon is inside or on its shadow', () => {
    fc.assert(
      fc.property(rectArb, upSampleArb, northArb, heightArb, (poly, sample, north, height) => {
        const shadow = shadowPolygon(poly, height, sample, north);
        expect(shadow.length).toBeGreaterThanOrEqual(3);
        for (const v of poly) expect(insideOrOn(v, shadow)).toBe(true);
      }),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 21: Shadows fall on the side facing away from the sun
  // The shadow includes the structure's own polygon, so the literal "every vertex" check
  // is applied to the projected (tip) vertices, and only when the projection is at least as
  // long as the polygon's radius (otherwise a tip can stay on the sun side of the centroid).
  // The extent check below holds for every case: along the sun direction the shadow adds
  // nothing beyond the polygon, and away from the sun it extends past the polygon.
  // **Validates: Requirements 5.8**
  it('extends away from the sun and never toward it', () => {
    fc.assert(
      fc.property(rectArb, upSampleArb, northArb, heightArb, (poly, sample, north, height) => {
        const shadow = shadowPolygon(poly, height, sample, north);
        expect(shadow.length).toBeGreaterThanOrEqual(3);
        const sun = sunVector(sample, north);
        const c = centroid(poly);

        const polyDots = poly.map((p) => dot([p[0] - c[0], p[1] - c[1]], sun));
        const shadowDots = shadow.map((p) => dot([p[0] - c[0], p[1] - c[1]], sun));

        // Nothing reaches further toward the sun than the polygon itself.
        expect(Math.max(...shadowDots)).toBeLessThanOrEqual(Math.max(...polyDots) + EPS);
        // The far end reaches at least as far from the sun as the polygon (the projection
        // can be ~0 m when the sun is nearly overhead).
        expect(Math.min(...shadowDots)).toBeLessThanOrEqual(Math.min(...polyDots) + EPS);

        // Literal property for tip vertices when the projection clears the polygon radius.
        const length = Math.min(height / Math.tan((sample.altitudeDeg * Math.PI) / 180), MAX_SHADOW_LENGTH_M);
        const radius = Math.max(...poly.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])));
        if (length >= radius) {
          for (const v of shadow) {
            if (distToFilled(v, poly) > EPS) {
              expect(dot([v[0] - c[0], v[1] - c[1]], sun)).toBeLessThanOrEqual(EPS);
            }
          }
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('is empty for a polygon with fewer than 3 points', () => {
    const sample: SunSample = { minutesFromMidnight: 720, altitudeDeg: 45, azimuthDeg: 180, sunUp: true };
    expect(shadowPolygon([[0, 0], [1, 1]], 5, sample, 0)).toEqual([]);
  });
});
