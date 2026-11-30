/**
 * Task 4.1: failing-first sun-engine tests for trees and louvred roofs.
 * These import `treeShadowPolygon` (src/sun/shadow.ts) and `TREE_TRANSMISSION`
 * (src/sun/sunHours.ts), which do not exist until tasks 4.2 and 4.3.
 *
 * Feature: landscape-elements, task 4.1.
 * **Validates: Requirements 13.3, 13.4, 13.5, 13.6, 13.7, 13.8, 13.9, 20.12, 20.13**
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { checkDesign } from '../checkDesign.js';
import { loadCatalogue } from '../plants/jsonPlantCatalogue.js';
import { DesignSchema } from '../schema.js';
import type { Design, Point, Structure, Tree, TreeKind } from '../types.js';
import { locationForPostcode } from './location.js';
import { MAX_SHADOW_LENGTH_M, treeShadowPolygon } from './shadow.js';
import { bedSunHours, TREE_TRANSMISSION } from './sunHours.js';
import { defaultAnalysisDates, sampleSunDay } from './sunPosition.js';
import type { SunSample } from './sunPosition.js';
import { winterShadowsFor } from './winterShadows.js';

const YEAR = 2025;
const JUNE = defaultAnalysisDates(YEAR)[2]!;

const rect = (x: number, y: number, w: number, h: number): Point[] => [
  [x, y], [x + w, y], [x + w, y + h], [x, y + h],
];

const tree = (over: Partial<Tree> = {}): Tree => ({
  id: 't1',
  name: 'Tree',
  position: [50, 50],
  height: 8,
  spread: 6,
  kind: 'broadleaf',
  castsShade: true,
  ...over,
});

const sample = (altitudeDeg: number, azimuthDeg: number, sunUp = true): SunSample => ({
  minutesFromMidnight: 720,
  altitudeDeg,
  azimuthDeg,
  sunUp,
});

const centre = (poly: Point[]): Point => [
  poly.reduce((s, p) => s + p[0], 0) / poly.length,
  poly.reduce((s, p) => s + p[1], 0) / poly.length,
];

function pointInPolygon([px, py]: Point, poly: Point[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!;
    const [xj, yj] = poly[j]!;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const design = (over: Partial<Design> = {}): Design => ({
  id: 'd',
  name: 'd',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: rect(0, 0, 100, 100),
  structures: [],
  beds: [],
  plantPlacements: [],
  ...over,
});

describe('treeShadowPolygon', () => {
  it('returns [] when the sun is down', () => {
    expect(treeShadowPolygon(tree(), sample(-5, 90, false), 0)).toEqual([]);
  });

  it('returns [] when the height is 0', () => {
    expect(treeShadowPolygon(tree({ height: 0 }), sample(40, 90), 0)).toEqual([]);
  });

  it('returns only the raised canopy disc translated by height / tan(altitude)', () => {
    const t = tree({ height: 10, spread: 6 });
    const poly = treeShadowPolygon(t, sample(45, 180), 0);
    expect(poly).toHaveLength(24);
    const [cx, cy] = centre(poly);
    // Sun due south, north angle 0: shadow falls north (page up) by 10 / tan(45 deg) = 10 m.
    expect(cx).toBeCloseTo(50, 6);
    expect(cy).toBeCloseTo(60, 6);
    for (const [x, y] of poly) expect(Math.hypot(x - cx, y - cy)).toBeCloseTo(3, 6);
  });

  it('does not sweep a solid column from the trunk to the canopy tip', () => {
    const poly = treeShadowPolygon(tree({ height: 10, spread: 6 }), sample(45, 180), 0);
    expect(pointInPolygon([50, 50], poly)).toBe(false);
    expect(Math.min(...poly.map((p) => p[1]))).toBeGreaterThan(50 + 3);
  });

  it('caps the translation at MAX_SHADOW_LENGTH_M', () => {
    const lowSun = treeShadowPolygon(tree({ height: 30 }), sample(5, 180), 0);
    expect(centre(lowSun)[1] - 50).toBeCloseTo(MAX_SHADOW_LENGTH_M, 6);
    const horizon = treeShadowPolygon(tree({ height: 8 }), sample(0.5, 180), 0);
    expect(centre(horizon)[1] - 50).toBeCloseTo(MAX_SHADOW_LENGTH_M, 6);
  });

  it('takes its direction from compassToPage(azimuth + 180, northAngle)', () => {
    // Sun due south with north angle 90: shadow bearing 360 -> page angle 90 (page right).
    const poly = treeShadowPolygon(tree({ height: 10 }), sample(45, 180), 90);
    const [cx, cy] = centre(poly);
    expect(cx).toBeCloseTo(60, 6);
    expect(cy).toBeCloseTo(50, 6);
  });
});

describe('a point next to the trunk at a mid-morning winter sample', () => {
  // MUST NOT BE WEAKENED, SKIPPED OR REMOVED. A real raised canopy leaves the ground
  // beside the trunk in sun when the sun is low and the shadow has moved away.
  it('is lit at about 09:30 on 21 June (inside the canopy radius, outside the translated disc)', () => {
    const t = tree({ position: [50, 50], height: 8, spread: 6 });
    const morning = sampleSunDay(locationForPostcode('4000'), JUNE).find(
      (s) => s.minutesFromMidnight === 570,
    )!;
    expect(morning.sunUp).toBe(true);

    const beside: Point = [50.5, 50];
    expect(Math.hypot(beside[0] - 50, beside[1] - 50)).toBeLessThan(t.spread / 2);

    const poly = treeShadowPolygon(t, morning, 0);
    expect(poly.length).toBeGreaterThanOrEqual(3);
    // The disc has moved clear of the trunk, so the point is not shaded.
    expect(pointInPolygon(beside, poly)).toBe(false);
    // And the shadow really is displaced, so the check is not vacuous.
    const [cx, cy] = centre(poly);
    expect(Math.hypot(cx - 50, cy - 50)).toBeGreaterThan(t.spread / 2 + 0.5);
  });
});

describe('TREE_TRANSMISSION', () => {
  it('has the specified values', () => {
    expect(TREE_TRANSMISSION).toEqual({ palm: 0.5, broadleaf: 0, conifer: 0 });
  });

  const bed = rect(35, 35, 12, 12);
  const withKind = (kind: TreeKind) => design({ trees: [tree({ kind, height: 8, spread: 6 })] });
  const hours = (d: Design) => bedSunHours(bed, undefined, d, JUNE);

  it('a broadleaf or conifer shadow blocks the sun fully and a palm shadow halves it', () => {
    const open = hours(design());
    const broadleaf = hours(withKind('broadleaf'));
    const conifer = hours(withKind('conifer'));
    const palm = hours(withKind('palm'));

    expect(broadleaf).toBeLessThan(open);
    expect(conifer).toBeCloseTo(broadleaf, 9);
    // Per sample: lit counts 1, palm shade counts 0.5 (= mean of 1 and 0), broadleaf shade counts 0.
    expect(palm).toBeCloseTo((open + broadleaf) / 2, 9);
    expect(palm).toBeGreaterThan(broadleaf);
    expect(palm).toBeLessThan(open);
  });
});

describe('winterShadowsFor with trees and louvred roofs', () => {
  const structure = (id: string, type: Structure['type'], poly: Point[], extra: Partial<Structure> = {}): Structure => ({
    id,
    name: id,
    type,
    polygon: poly,
    ...extra,
  });

  const bestJuneSample = (d: Design): SunSample => {
    let best: SunSample | undefined;
    for (const s of sampleSunDay(locationForPostcode(d.postcode), defaultAnalysisDates(YEAR)[2]!)) {
      if (s.sunUp && (best === undefined || s.altitudeDeg > best.altitudeDeg)) best = s;
    }
    return best!;
  };

  const d = design({
    structures: [
      structure('house', 'house', rect(10, 10, 8, 6)),
      structure('closed-roof', 'louvred_roof', rect(30, 10, 4, 4), { louvreState: 'closed' }),
      structure('open-roof', 'louvred_roof', rect(40, 10, 4, 4), { louvreState: 'open' }),
      structure('stateless-roof', 'louvred_roof', rect(50, 10, 4, 4)),
      structure('pool', 'pool', rect(60, 10, 4, 4)),
      structure('net', 'netted_enclosure', rect(70, 10, 4, 4)),
    ],
    trees: [tree({ id: 'tree-a', position: [20, 60] }), tree({ id: 'tree-b', position: [40, 60], kind: 'palm' })],
  });

  it('has one entry per Tree and one per shade-casting Structure', () => {
    const ids = winterShadowsFor(d, YEAR).map((e) => e.structureId).sort();
    expect(ids).toEqual(['closed-roof', 'house', 'tree-a', 'tree-b']);
  });

  it('a closed louvred roof casts a shadow and an open or stateless one has no entry', () => {
    const entries = winterShadowsFor(d, YEAR);
    expect(entries.find((e) => e.structureId === 'closed-roof')!.polygon.length).toBeGreaterThan(2);
    expect(entries.some((e) => e.structureId === 'open-roof')).toBe(false);
    expect(entries.some((e) => e.structureId === 'stateless-roof')).toBe(false);
  });

  it('a Tree entry is the raised canopy disc at the highest-altitude 21 June sample', () => {
    const entries = winterShadowsFor(d, YEAR);
    const best = bestJuneSample(d);
    for (const t of d.trees!) {
      expect(entries.find((e) => e.structureId === t.id)!.polygon).toEqual(
        treeShadowPolygon(t, best, d.northAngle),
      );
    }
  });
});

describe('winterShadowsFor for existing types still matches the golden', () => {
  it('legacy fixture winter shadows equal legacy.check.golden.json', () => {
    const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'golden');
    const read = (n: string) => JSON.parse(readFileSync(path.join(dir, n), 'utf8'));
    const fixture = DesignSchema.parse(read('legacy-design.fixture.json')) as Design;
    const golden = read('legacy.check.golden.json');
    // Goldens store ids as id-N in order of first appearance across the whole six-field output
    // (same normalisation as src/golden.preservation.test.ts), so normalise the same way.
    const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g;
    const normalise = (value: unknown): Record<string, unknown> => {
      const seen = new Map<string, string>();
      const json = JSON.stringify(value, null, 2).replace(UUID, (m) => {
        if (!seen.has(m)) seen.set(m, `id-${seen.size + 1}`);
        return seen.get(m)!;
      });
      return JSON.parse(json);
    };
    const r = checkDesign(fixture, loadCatalogue(), YEAR) as unknown as Record<string, unknown>;
    const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
    const warnings = [...(r.warnings as Array<Record<string, string>>)].sort(
      (a, b) =>
        cmp(String(a.plantId), String(b.plantId)) ||
        cmp(String(a.kind), String(b.kind)) ||
        cmp(String(a.message), String(b.message)),
    );
    const actual = normalise({
      beds: r.beds,
      warnings,
      unknownPlantIds: r.unknownPlantIds,
      plants: r.plants,
      location: r.location,
      winterShadows: winterShadowsFor(fixture, YEAR),
    });
    expect(actual.winterShadows).toEqual(golden.winterShadows);
  });
});
