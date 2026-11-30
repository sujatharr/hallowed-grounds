/**
 * Task 4.4: property tests for the landscape-elements sun engine (Properties 17, 20, 21).
 */
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { Design, Point, Structure, StructureType, Tree, TreeKind } from '../types.js';
import { locationForPostcode } from './location.js';
import { compassToPage } from './pageDirection.js';
import { MAX_SHADOW_LENGTH_M, treeShadowPolygon } from './shadow.js';
import {
  bedSunHours,
  pointSunHours,
  samplePoints,
  shadowCastersFor,
  TREE_TRANSMISSION,
  treeShadowCasters,
} from './sunHours.js';
import { defaultAnalysisDates, sampleSunDay } from './sunPosition.js';
import type { AnalysisDate, SunSample } from './sunPosition.js';
import { winterShadowsFor } from './winterShadows.js';

const RUNS = 20;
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

/** Shade-casting obstacles that already exist in the model. */
const castingArb: fc.Arbitrary<Structure> = fc.record({
  id: fc.uuid(),
  name: fc.constant('s'),
  type: fc.constantFrom<StructureType>('house', 'shed', 'fence', 'water_tank', 'garage', 'gazebo'),
  polygon: rectArb,
  height: fc.double({ min: 0.5, max: 12, noNaN: true }),
});

const mkDesign = (postcode: string, northAngle: number, structures: Structure[], trees: Tree[] = []): Design => ({
  id: 'd', name: 'd', postcode, northAngle,
  lotBoundary: square(0, 0, 100), structures, beds: [], plantPlacements: [], trees,
});

// Independent ray-casting point-in-polygon for the reference model.
function pip([px, py]: Point, poly: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const treeArb: fc.Arbitrary<Tree> = fc.record({
  id: fc.uuid(),
  name: fc.constant('Tree'),
  position: fc.tuple(fc.double({ min: 20, max: 80, noNaN: true }), fc.double({ min: 20, max: 80, noNaN: true })) as fc.Arbitrary<Point>,
  height: fc.double({ min: 0.5, max: 40, noNaN: true }),
  spread: fc.double({ min: 0.5, max: 30, noNaN: true }),
  kind: fc.constantFrom<TreeKind>('palm', 'broadleaf', 'conifer'),
  castsShade: fc.constant(true),
});

const sunSampleArb: fc.Arbitrary<SunSample> = fc.record({
  minutesFromMidnight: fc.constant(720),
  altitudeDeg: fc.double({ min: 1, max: 89, noNaN: true }),
  azimuthDeg: fc.double({ min: 0, max: 360, noNaN: true, maxExcluded: true }),
  sunUp: fc.constant(true),
});

describe('sun engine properties (landscape-elements)', () => {
  it('Property 17: Tree shadow uses the raised canopy disc, not a solid column', () => {
    // Feature: landscape-elements, Property 17: Tree shadow uses the raised canopy disc, not a solid column
    // **Validates: Requirements 13.5, 13.6, 13.7**
    fc.assert(
      fc.property(treeArb, sunSampleArb, northArb, (tree, sample, northAngle) => {
        const poly = treeShadowPolygon(tree, sample, northAngle);
        const r = tree.spread / 2;
        const length = Math.min(tree.height / Math.tan((sample.altitudeDeg * Math.PI) / 180), MAX_SHADOW_LENGTH_M);
        const pageRad = (compassToPage(sample.azimuthDeg + 180, northAngle) * Math.PI) / 180;
        const cx = tree.position[0] + Math.sin(pageRad) * length;
        const cy = tree.position[1] + Math.cos(pageRad) * length;

        // The polygon is the canopy disc translated away from the sun, and nothing else.
        expect(poly.length).toBeGreaterThanOrEqual(3);
        const mx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
        const my = poly.reduce((s, p) => s + p[1], 0) / poly.length;
        expect(mx).toBeCloseTo(cx, 6);
        expect(my).toBeCloseTo(cy, 6);
        for (const [x, y] of poly) expect(Math.hypot(x - cx, y - cy)).toBeCloseTo(r, 6);
      }),
      { numRuns: RUNS },
    );
  });

  it('Property 17: points under the canopy are shaded only inside the translated disc, at TREE_TRANSMISSION', () => {
    // Feature: landscape-elements, Property 17: Tree shadow uses the raised canopy disc, not a solid column
    // **Validates: Requirements 13.5, 13.6, 13.7**
    expect(TREE_TRANSMISSION).toEqual({ palm: 0.5, broadleaf: 0, conifer: 0 });
    fc.assert(
      fc.property(
        treeArb,
        postcodeArb,
        dateArb,
        northArb,
        // Capped at 0.9: a point exactly on the shadow outline is ambiguous (the engine counts the
        // boundary as inside, the plain ray-casting reference does not), so it is not a valid sample.
        fc.double({ min: 0, max: 0.9, noNaN: true }),
        fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }),
        fc.boolean(),
        fc.nat(47),
        (tree, postcode, date, northAngle, frac, angle, nearTrunk, sampleIdx) => {
          const loc = locationForPostcode(postcode);
          const samples = sampleSunDay(loc, date);
          const up = samples.filter((s) => s.sunUp);
          fc.pre(up.length > 0);
          const r = tree.spread / 2;
          // Either a point inside the canopy radius beside the trunk, or inside one sample's translated disc.
          let anchor: Point = tree.position;
          if (!nearTrunk) {
            const poly = treeShadowPolygon(tree, up[sampleIdx % up.length]!, northAngle);
            anchor = [
              poly.reduce((s, p) => s + p[0], 0) / poly.length,
              poly.reduce((s, p) => s + p[1], 0) / poly.length,
            ];
          }
          const point: Point = [anchor[0] + frac * r * Math.cos(angle), anchor[1] + frac * r * Math.sin(angle)];

          let expected = 0;
          for (const s of up) {
            const shaded = pip(point, treeShadowPolygon(tree, s, northAngle));
            expected += shaded ? TREE_TRANSMISSION[tree.kind] : 1;
          }
          expected *= 0.5;
          const d = mkDesign(postcode, northAngle, [], [tree]);
          expect(pointSunHours(point, treeShadowCasters(d), [], loc, date, northAngle)).toBeCloseTo(expected, 9);
        },
      ),
      { numRuns: RUNS },
    );
  }, TIMEOUT_MS);

  it('Property 17: a point next to the trunk is lit at a mid-morning winter sample', () => {
    // Feature: landscape-elements, Property 17: Tree shadow uses the raised canopy disc, not a solid column
    // **Validates: Requirements 13.5, 13.6, 13.7**
    // MUST NOT BE WEAKENED, SKIPPED OR REMOVED.
    const june = defaultAnalysisDates(2025)[2]!;
    fc.assert(
      fc.property(
        fc.constantFrom<TreeKind>('palm', 'broadleaf', 'conifer'),
        fc.double({ min: 6, max: 12, noNaN: true }),
        fc.double({ min: 2, max: 8, noNaN: true }),
        fc.double({ min: 0.1, max: 0.9, noNaN: true }),
        fc.double({ min: 0, max: 2 * Math.PI, noNaN: true }),
        (kind, height, spread, frac, angle) => {
          const tree: Tree = {
            id: 't', name: 'Tree', position: [50, 50], height, spread, kind, castsShade: true,
          };
          const morning = sampleSunDay(locationForPostcode('4000'), june).find((s) => s.minutesFromMidnight === 570)!;
          expect(morning.sunUp).toBe(true);
          const poly = treeShadowPolygon(tree, morning, 0);
          const point: Point = [50 + frac * (spread / 2) * Math.cos(angle), 50 + frac * (spread / 2) * Math.sin(angle)];
          // The disc has moved off the trunk by more than the point's distance plus the radius is allowed to cover.
          const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
          const cy = poly.reduce((s, p) => s + p[1], 0) / poly.length;
          fc.pre(Math.hypot(cx - 50, cy - 50) > spread / 2 + frac * (spread / 2) + 1e-6);
          expect(pip(point, poly)).toBe(false);
        },
      ),
      { numRuns: RUNS },
    );

    // Fixed case: 8 m broadleaf, 6 m spread, point 0.5 m from the trunk.
    const t: Tree = { id: 't', name: 'Tree', position: [50, 50], height: 8, spread: 6, kind: 'broadleaf', castsShade: true };
    const morning = sampleSunDay(locationForPostcode('4000'), june).find((s) => s.minutesFromMidnight === 570)!;
    expect(pip([50.5, 50], treeShadowPolygon(t, morning, 0))).toBe(false);
  });

  const noShadowArb: fc.Arbitrary<Structure> = fc
    .record({
      id: fc.uuid(),
      polygon: rectArb,
      pick: fc.constantFrom('pool', 'pool_fence', 'deck', 'lawn', 'open_roof', 'stateless_roof', 'patio', 'path'),
      height: fc.double({ min: 0, max: 5, noNaN: true }),
    })
    .map(({ id, polygon, pick, height }): Structure => {
      const base = { id, name: 'n', polygon };
      switch (pick) {
        case 'open_roof':
          return { ...base, type: 'louvred_roof', louvreState: 'open', height };
        case 'stateless_roof':
          return { ...base, type: 'louvred_roof', height };
        case 'patio':
        case 'path':
          return { ...base, type: pick }; // default height 0: empty shadow polygon
        default:
          return { ...base, type: pick as StructureType, height };
      }
    });

  it('Property 20: Adding a no-shadow item never changes sun hours', () => {
    // Feature: landscape-elements, Property 20: Adding a no-shadow item never changes sun hours
    // **Validates: Requirements 13.14**
    fc.assert(
      fc.property(
        rectArb,
        rectArb,
        fc.array(castingArb, { maxLength: 2 }),
        fc.array(treeArb, { maxLength: 1 }),
        noShadowArb,
        postcodeArb,
        dateArb,
        northArb,
        (bed, lawn, existing, trees, extra, postcode, date, northAngle) => {
          const before = mkDesign(postcode, northAngle, existing, trees);
          const after = mkDesign(postcode, northAngle, [...existing, extra], trees);
          expect(bedSunHours(bed, undefined, after, date)).toBe(bedSunHours(bed, undefined, before, date));
          expect(bedSunHours(lawn, undefined, after, date)).toBe(bedSunHours(lawn, undefined, before, date));
          const loc = locationForPostcode(postcode);
          for (const p of samplePoints(lawn)) {
            expect(pointSunHours(p, [...shadowCastersFor(after), ...treeShadowCasters(after)], [], loc, date, northAngle)).toBe(
              pointSunHours(p, [...shadowCastersFor(before), ...treeShadowCasters(before)], [], loc, date, northAngle),
            );
          }
          // The new item never has a shadow: no entry, or (patio/path at height 0) an entry with an empty polygon.
          for (const e of winterShadowsFor(after, 2025).filter((w) => w.structureId === extra.id)) {
            expect(e.polygon).toEqual([]);
          }
        },
      ),
      { numRuns: RUNS },
    );
  }, TIMEOUT_MS);

  it('Property 21: Closing a louvred roof never increases sun hours', () => {
    // Feature: landscape-elements, Property 21: Closing a louvred roof never increases sun hours
    // **Validates: Requirements 13.15**
    fc.assert(
      fc.property(
        rectArb,
        rectArb,
        fc.double({ min: 1.5, max: 6, noNaN: true }),
        fc.array(castingArb, { maxLength: 2 }),
        fc.array(treeArb, { maxLength: 1 }),
        fc.option(fc.constant('open' as const), { nil: undefined }),
        postcodeArb,
        dateArb,
        northArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        (bed, roofPoly, roofHeight, others, trees, openState, postcode, date, northAngle, frac) => {
          const roof = (louvreState?: 'open' | 'closed'): Structure => ({
            id: 'roof', name: 'roof', type: 'louvred_roof', polygon: roofPoly, height: roofHeight,
            ...(louvreState ? { louvreState } : {}),
          });
          const open = mkDesign(postcode, northAngle, [...others, roof(openState)], trees);
          const closed = mkDesign(postcode, northAngle, [...others, roof('closed')], trees);
          expect(bedSunHours(bed, undefined, closed, date)).toBeLessThanOrEqual(bedSunHours(bed, undefined, open, date) + 1e-9);

          // A point under the roof's own shadow area.
          const p: Point = [roofPoly[0]![0] + frac * (roofPoly[2]![0] - roofPoly[0]![0]), roofPoly[0]![1] + frac * (roofPoly[2]![1] - roofPoly[0]![1])];
          const loc = locationForPostcode(postcode);
          const casters = (d: Design) => [...shadowCastersFor(d), ...treeShadowCasters(d)];
          expect(pointSunHours(p, casters(closed), [], loc, date, northAngle)).toBeLessThanOrEqual(
            pointSunHours(p, casters(open), [], loc, date, northAngle) + 1e-9,
          );
        },
      ),
      { numRuns: RUNS },
    );
  }, TIMEOUT_MS);
});
