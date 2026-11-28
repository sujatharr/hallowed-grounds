import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { resolveHeight } from '../structureHeight.js';
import { isEnclosureType, OBSTACLE_TYPES } from '../types.js';
import type { Design, EnclosureType, Point, Structure } from '../types.js';
import { locationForPostcode } from './location.js';
import { shadowPolygon } from './shadow.js';
import { bedSunHours, pointSunHours, samplePoints, TRANSMISSION } from './sunHours.js';
import type { ShadowCaster } from './sunHours.js';
import { sampleSunDay } from './sunPosition.js';
import type { AnalysisDate } from './sunPosition.js';

const RUNS = 100;
const DESIGN_RUNS = 25;
const TIMEOUT_MS = 30_000;

const square = (x: number, y: number, s: number): Point[] => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
const rect = (x: number, y: number, w: number, h: number): Point[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];

const dateArb: fc.Arbitrary<AnalysisDate> = fc.record({
  year: fc.constant(2025),
  month: fc.integer({ min: 0, max: 11 }),
  day: fc.integer({ min: 1, max: 28 }),
});
const postcodeArb = fc.constantFrom('4000', '2000', '3000', '6000', '7000', '5000');
const northArb = fc.double({ min: 0, max: 360, noNaN: true, maxExcluded: true });

const rectArb = fc
  .record({
    x: fc.double({ min: 10, max: 80, noNaN: true }),
    y: fc.double({ min: 10, max: 80, noNaN: true }),
    w: fc.double({ min: 0.3, max: 6, noNaN: true }),
    h: fc.double({ min: 0.3, max: 6, noNaN: true }),
  })
  .map(({ x, y, w, h }) => rect(x, y, w, h));

const obstacleArb: fc.Arbitrary<Structure> = fc.record({
  id: fc.uuid(),
  name: fc.constant('s'),
  type: fc.constantFrom(...OBSTACLE_TYPES),
  polygon: rectArb,
  height: fc.double({ min: 0, max: 30, noNaN: true }),
});
const enclosureArb: fc.Arbitrary<Structure> = fc.record({
  id: fc.uuid(),
  name: fc.constant('e'),
  type: fc.constantFrom<EnclosureType>('shade_house', 'netted_enclosure', 'glasshouse'),
  polygon: rectArb,
  height: fc.double({ min: 0, max: 5, noNaN: true }),
});

const mkDesign = (postcode: string, northAngle: number, structures: Structure[]): Design => ({
  id: 'd', name: 'd', postcode, northAngle,
  lotBoundary: square(0, 0, 100), structures, beds: [], plantPlacements: [],
});

// Independent ray-casting point-in-polygon for the reference model.
function pip(p: Point, poly: readonly Point[], tol = 1e-9): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  if (inside) return true;
  // boundary tolerance
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    const len = Math.hypot(xj - xi, yj - yi);
    if (len === 0) continue;
    const cross = Math.abs((p[0] - xi) * (yj - yi) - (p[1] - yi) * (xj - xi)) / len;
    const dot = (p[0] - xi) * (xj - xi) + (p[1] - yi) * (yj - yi);
    if (cross <= tol && dot >= -tol && dot <= len * len + tol) return true;
  }
  return false;
}

describe('sunHours properties', () => {
  it('Property 22: point Sun_Hours = sunlit half-hours x transmission', () => {
    // Feature: plants-and-sun, Property 22: Point Sun_Hours equals sunlit half-hours times transmission
    // **Validates: Requirements 6.1, 6.2, 9.13**
    fc.assert(
      fc.property(
        fc.record({ x: fc.double({ min: 0, max: 100, noNaN: true }), y: fc.double({ min: 0, max: 100, noNaN: true }) }),
        fc.array(obstacleArb, { maxLength: 3 }),
        fc.array(enclosureArb, { maxLength: 2 }),
        postcodeArb,
        dateArb,
        northArb,
        (pt, obstacles, enclosures, postcode, date, northAngle) => {
          const point: Point = [pt.x, pt.y];
          const loc = locationForPostcode(postcode);
          const casters: ShadowCaster[] = [...obstacles, ...enclosures].map((s) => ({
            polygon: s.polygon,
            effectiveHeight: resolveHeight(s),
            isEnclosure: isEnclosureType(s.type),
          }));
          const encInfo = enclosures.map((e) => ({
            polygon: e.polygon,
            transmission: TRANSMISSION[e.type as EnclosureType],
          }));
          let lit = 0;
          for (const s of sampleSunDay(loc, date)) {
            if (!s.sunUp) continue;
            const shaded = obstacles.some((o) => {
              const sh = shadowPolygon(o.polygon, resolveHeight(o), s, northAngle);
              return sh.length >= 3 && pip(point, sh);
            });
            if (!shaded) lit++;
          }
          const enc = encInfo.find((e) => pip(point, e.polygon));
          const expected = lit * 0.5 * (enc ? enc.transmission : 1);
          expect(pointSunHours(point, casters, encInfo, loc, date, northAngle)).toBeCloseTo(expected, 9);
        },
      ),
      { numRuns: RUNS },
    );
  });

  it('Property 23: Sample_Points cover vertices and a bounded interior grid', () => {
    // Feature: plants-and-sun, Property 23: Sample_Points cover the bed's vertices and a bounded interior grid
    // **Validates: Requirements 6.4, 6.5**
    const polyArb = fc.oneof(
      rectArb,
      rectArb.map((r) => [r[0]!, r[1]!, r[2]!] as Point[]), // triangle
    );
    fc.assert(
      fc.property(polyArb, (poly) => {
        const pts = samplePoints(poly);
        for (const v of poly) expect(pts).toContainEqual(v);
        const extras = pts.slice(poly.length);
        expect(extras.length).toBeGreaterThanOrEqual(1);
        const xs = poly.map((p) => p[0]);
        const ys = poly.map((p) => p[1]);
        for (const e of extras) {
          expect(pip(e, poly, 1e-6)).toBe(true);
          expect(e[0]).toBeGreaterThanOrEqual(Math.min(...xs) - 1e-9);
          expect(e[0]).toBeLessThanOrEqual(Math.max(...xs) + 1e-9);
        }
        // Grid spacing: consecutive distinct x (and y) values are at most 0.5 m apart for rectangles.
        if (poly.length === 4) {
          for (const axis of [0, 1] as const) {
            const vals = [...new Set(extras.map((e) => e[axis]))].sort((a, b) => a - b);
            for (let i = 1; i < vals.length; i++) expect(vals[i]! - vals[i - 1]!).toBeLessThanOrEqual(0.5 + 1e-9);
          }
        }
      }),
      { numRuns: RUNS },
    );
  });

  it('Property 24: bed Sun_Hours is the mean of its Sample_Points', () => {
    // Feature: plants-and-sun, Property 24: Bed Sun_Hours is the average of its Sample_Points
    // **Validates: Requirements 6.6**
    fc.assert(
      fc.property(
        rectArb,
        fc.array(obstacleArb, { maxLength: 3 }),
        postcodeArb,
        dateArb,
        northArb,
        (bed, obstacles, postcode, date, northAngle) => {
          const d = mkDesign(postcode, northAngle, obstacles);
          const loc = locationForPostcode(postcode);
          const casters: ShadowCaster[] = obstacles.map((s) => ({
            polygon: s.polygon, effectiveHeight: resolveHeight(s), isEnclosure: false,
          }));
          const pts = samplePoints(bed);
          const mean = pts.reduce((a, p) => a + pointSunHours(p, casters, [], loc, date, northAngle), 0) / pts.length;
          expect(bedSunHours(bed, undefined, d, date)).toBeCloseTo(mean, 9);
        },
      ),
      { numRuns: DESIGN_RUNS },
    );
  }, TIMEOUT_MS);

  it('Property 25: bed Sun_Hours is within 0..24', () => {
    // Feature: plants-and-sun, Property 25: For any Design, Bed and Analysis_Date, Sun_Hours is between 0 and 24 inclusive.
    // **Validates: Requirements 6.8**
    fc.assert(
      fc.property(
        rectArb,
        fc.array(fc.oneof(obstacleArb, enclosureArb), { maxLength: 4 }),
        postcodeArb,
        dateArb,
        northArb,
        (bed, structures, postcode, date, northAngle) => {
          const d = mkDesign(postcode, northAngle, structures);
          const h = bedSunHours(bed, undefined, d, date);
          expect(h).toBeGreaterThanOrEqual(0);
          expect(h).toBeLessThanOrEqual(24);
        },
      ),
      { numRuns: DESIGN_RUNS },
    );
  }, TIMEOUT_MS);

  it('Property 27: removing structures never reduces a bed\'s sun hours', () => {
    // Feature: plants-and-sun, Property 27: Removing structures never reduces a bed's sun hours
    // **Validates: Requirements 6.11**
    fc.assert(
      fc.property(
        rectArb,
        fc.array(obstacleArb, { maxLength: 4 }),
        postcodeArb,
        dateArb,
        northArb,
        (bed, obstacles, postcode, date, northAngle) => {
          const withS = bedSunHours(bed, undefined, mkDesign(postcode, northAngle, obstacles), date);
          const without = bedSunHours(bed, undefined, mkDesign(postcode, northAngle, []), date);
          expect(withS).toBeLessThanOrEqual(without + 1e-9);
        },
      ),
      { numRuns: DESIGN_RUNS },
    );
  }, TIMEOUT_MS);
});

describe('sunHours enclosure and shade examples', () => {
  const winter: AnalysisDate = { year: 2025, month: 5, day: 21 }; // 21 June, southern winter
  const bed = square(50, 50, 2);
  const open = bedSunHours(bed, undefined, mkDesign('4000', 0, []), winter);

  it.each([
    ['shade_house', 0.5],
    ['netted_enclosure', 0.9],
    ['glasshouse', 1.0],
  ] as const)('%s lets through %s of an open bed\'s hours', (type, factor) => {
    // **Validates: Requirements 17.1, 17.2, 17.6**
    const d = mkDesign('4000', 0, [{ id: 'e', name: 'e', type, polygon: square(49, 49, 4), height: 2.5 }]);
    expect(open).toBeGreaterThan(0);
    expect(bedSunHours(bed, 'e', d, winter)).toBeCloseTo(open * factor, 9);
  });

  it('a bed on the shady side of a tall house gets fewer Winter_Hours than in an open lot', () => {
    // **Validates: Requirements 17.14**
    // Brisbane winter sun is in the north; with northAngle 0 north is the page top, so a house
    // just above the bed (higher y) casts its shadow down the page onto the bed.
    const house: Structure = { id: 'h', name: 'h', type: 'house', polygon: rect(46, 52.5, 8, 4), height: 8 };
    const shaded = bedSunHours(bed, undefined, mkDesign('4000', 0, [house]), winter);
    expect(shaded).toBeLessThan(open);
  });
});
