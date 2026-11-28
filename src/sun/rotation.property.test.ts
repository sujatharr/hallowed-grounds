import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Point } from '../types.js';
import { compassToPage } from './pageDirection.js';
import { MAX_SHADOW_LENGTH_M, shadowPolygon } from './shadow.js';
import type { SunSample } from './sunPosition.js';

const EPS = 1e-6;
const RUNS = 25;
const TIMEOUT_MS = 30_000;

const rectArb: fc.Arbitrary<Point[]> = fc
  .record({
    x: fc.double({ min: 0, max: 50, noNaN: true }),
    y: fc.double({ min: 0, max: 50, noNaN: true }),
    w: fc.double({ min: 0.5, max: 20, noNaN: true }),
    h: fc.double({ min: 0.5, max: 20, noNaN: true }),
  })
  .map(({ x, y, w, h }) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as Point[]);

const sampleArb: fc.Arbitrary<SunSample> = fc.record({
  minutesFromMidnight: fc.constant(720),
  altitudeDeg: fc.double({ min: 5, max: 85, noNaN: true }),
  azimuthDeg: fc.double({ min: 0, max: 360, noNaN: true, maxExcluded: true }),
  sunUp: fc.constant(true),
});

const heightArb = fc.double({ min: 0.5, max: 30, noNaN: true });
const angleArb = fc.double({ min: 0, max: 360, noNaN: true, maxExcluded: true });

/** Unit page vector pointing from the structure toward the sun. */
function sunVector(sample: SunSample, northAngle: number): Point {
  const rad = (compassToPage(sample.azimuthDeg, northAngle) * Math.PI) / 180;
  return [Math.sin(rad), Math.cos(rad)];
}

const proj = (p: Point, v: Point) => p[0] * v[0] + p[1] * v[1];

function checkAngle(poly: Point[], height: number, sample: SunSample, northAngle: number): void {
  const shadow = shadowPolygon(poly, height, sample, northAngle);
  expect(shadow.length).toBeGreaterThanOrEqual(3);

  const s = sunVector(sample, northAngle);
  const polyMin = Math.min(...poly.map((p) => proj(p, s)));
  const polyMax = Math.max(...poly.map((p) => proj(p, s)));
  const shMin = Math.min(...shadow.map((p) => proj(p, s)));
  const shMax = Math.max(...shadow.map((p) => proj(p, s)));

  const length = Math.min(height / Math.tan((sample.altitudeDeg * Math.PI) / 180), MAX_SHADOW_LENGTH_M);

  // Shadow never reaches toward the sun past the structure...
  expect(shMax).toBeLessThanOrEqual(polyMax + EPS);
  // ...and extends away from the sun by the shadow length.
  expect(shMin).toBeCloseTo(polyMin - length, 5);
}

describe('rotation property', () => {
  // Feature: plants-and-sun, Property 26: Rotating the lot moves shadows to the matching side
  // **Validates: Requirements 6.10, 17.3, 17.14**
  it(
    'shadows stay on the side facing away from the sun at northAngle 0/90/180/270 and random angles',
    () => {
      fc.assert(
        fc.property(
          rectArb,
          heightArb,
          sampleArb,
          fc.array(angleArb, { minLength: 1, maxLength: 4 }),
          (poly, height, sample, randomAngles) => {
            for (const angle of [0, 90, 180, 270, ...randomAngles]) {
              checkAngle(poly, height, sample, angle);
            }
          },
        ),
        { numRuns: RUNS },
      );
    },
    TIMEOUT_MS,
  );

  it(
    'with the sun due south at noon, 0/90/180/270 put the shadow on the page side matching north',
    () => {
      const poly: Point[] = [[10, 10], [14, 10], [14, 14], [10, 14]];
      const sample: SunSample = { minutesFromMidnight: 720, altitudeDeg: 45, azimuthDeg: 180, sunUp: true };
      // Shadow falls toward north. Expected page direction of north per northAngle.
      const expected: Record<number, (dx: number, dy: number) => boolean> = {
        0: (_dx, dy) => dy > 1, // north is up
        90: (dx) => dx > 1, // north is right
        180: (_dx, dy) => dy < -1, // north is down
        270: (dx) => dx < -1, // north is left
      };
      for (const angle of [0, 90, 180, 270]) {
        const sh = shadowPolygon(poly, 5, sample, angle);
        const cx = sh.reduce((a, p) => a + p[0], 0) / sh.length;
        const cy = sh.reduce((a, p) => a + p[1], 0) / sh.length;
        expect(expected[angle]!(cx - 12, cy - 12)).toBe(true);
      }
    },
    TIMEOUT_MS,
  );
});
