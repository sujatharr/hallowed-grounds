/**
 * plan-3d-view task 1.3. The six pre-existing check_design fields must not change when the
 * additive fields (structureHeights, sceneSun, windowViews, plants[].matureSpread/matureHeight)
 * are present. Goldens in src/golden/ are only READ, never written.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { DesignSchema } from './schema.js';
import { locationForPostcode } from './sun/location.js';
import { bedSunDetail } from './sun/sunHours.js';
import { defaultAnalysisDates } from './sun/sunPosition.js';
import { winterShadowsFor } from './sun/winterShadows.js';
import type { Design, Facing, Point, StructureType, Window } from './types.js';

const YEAR = 2025;
const NUM_RUNS = 20;
const catalogue = loadCatalogue();
const GOLDEN_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'golden');
const readGolden = (name: string) => JSON.parse(readFileSync(path.join(GOLDEN_DIR, name), 'utf8'));

const SIX = ['beds', 'warnings', 'unknownPlantIds', 'plants', 'location', 'winterShadows'] as const;
/** Keys the result had before this feature (the six plus the two earlier additive ones). */
const OLD_KEYS = [...SIX, 'siteWarnings', 'keptItems'];
const NEW_KEYS = ['structureHeights', 'sceneSun', 'windowViews'];
const PLANT_OLD_KEYS = ['botanicalName', 'category', 'commonName', 'form'];

const rect = (x: number, y: number, w: number, h: number): Point[] => [
  [x, y], [x + w, y], [x + w, y + h], [x, y + h],
];

const FACINGS: Facing[] = [
  'north', 'north_east', 'east', 'south_east', 'south', 'south_west', 'west', 'north_west',
];
const PLANT_IDS = ['basil', 'rosemary', 'meyer_lemon', 'cherry_tomato', 'not_in_catalogue'];

const designArb: fc.Arbitrary<Design> = fc
  .record({
    northAngle: fc.integer({ min: 0, max: 359 }),
    postcode: fc.constantFrom('4000', '4101', '2000'),
    hasPets: fc.boolean(),
    structures: fc.array(
      fc.record({
        type: fc.constantFrom<StructureType>('house', 'shed', 'fence', 'patio'),
        x: fc.integer({ min: 10, max: 60 }),
        y: fc.integer({ min: 10, max: 60 }),
        w: fc.integer({ min: 1, max: 8 }),
        h: fc.integer({ min: 1, max: 8 }),
        height: fc.option(fc.double({ min: 0, max: 8, noNaN: true }), { nil: undefined }),
      }),
      { maxLength: 3 },
    ),
    beds: fc.array(
      fc.record({
        x: fc.integer({ min: 2, max: 8 }),
        y: fc.integer({ min: 2, max: 8 }),
        w: fc.integer({ min: 1, max: 5 }),
        h: fc.integer({ min: 1, max: 5 }),
      }),
      { minLength: 1, maxLength: 2 },
    ),
    plants: fc.array(
      fc.record({
        plantId: fc.constantFrom(...PLANT_IDS),
        bed: fc.integer({ min: 0, max: 1 }),
        dx: fc.double({ min: 0, max: 1, noNaN: true }),
        spread: fc.double({ min: 0.2, max: 2, noNaN: true }),
      }),
      { maxLength: 4 },
    ),
    windows: fc.array(fc.constantFrom(...FACINGS), { maxLength: 3 }),
  })
  .map((s) => {
    const structures = s.structures.map((o, i) => ({
      id: `s${i}`,
      name: `S${i}`,
      type: o.type,
      polygon: rect(o.x, o.y, o.w, o.h),
      ...(o.height === undefined ? {} : { height: o.height }),
    }));
    const beds = s.beds.map((b, i) => ({
      id: `b${i}`,
      name: `Bed ${i}`,
      polygon: rect(b.x, b.y, b.w, b.h),
      surface: 'mulch' as const,
    }));
    const plantPlacements = s.plants.map((p, i) => {
      const bed = beds[p.bed % beds.length]!;
      return {
        id: `p${i}`,
        plantId: p.plantId,
        bedId: bed.id,
        position: [bed.polygon[0]![0] + p.dx, bed.polygon[0]![1] + p.dx] as Point,
        spread: p.spread,
      };
    });
    const windows: Window[] = structures.length
      ? s.windows.map((facing, i) => ({
          id: `w${i}`,
          name: `W${i}`,
          structureId: structures[0]!.id,
          position: structures[0]!.polygon[0]!,
          facing,
        }))
      : [];
    const design: Design = {
      id: 'd',
      name: 'd',
      postcode: s.postcode,
      northAngle: s.northAngle,
      lotBoundary: rect(0, 0, 80, 80),
      structures,
      beds,
      plantPlacements,
      hasPets: s.hasPets,
      ...(windows.length ? { windows } : {}),
    };
    return design;
  });

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const sorted = (xs: string[]) => [...xs].sort();

/** The plants field with only the two additive fields removed. */
function stripPlants(plants: Record<string, any>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [id, entry] of Object.entries(plants)) {
    const { matureSpread: _s, matureHeight: _h, ...rest } = entry;
    out[id] = rest;
  }
  return out;
}

describe('check_design backward compatibility', () => {
  // Feature: plan-3d-view, Property 14: Backward-compatible check_design fields
  // **Validates: Requirements 10.7, 10.8, 10.13**
  it('the six pre-existing fields are unchanged by the additive fields', () => {
    const [summerDate, , winterDate] = defaultAnalysisDates(YEAR);
    fc.assert(
      fc.property(designArb, (design) => {
        const result = checkDesign(design, catalogue, YEAR) as unknown as Record<string, any>;

        // (a) key set: exactly the old keys plus the three new ones, so any other new key fails.
        expect(sorted(Object.keys(result))).toEqual(sorted([...OLD_KEYS, ...NEW_KEYS]));

        // (b) plants: only matureSpread/matureHeight added; the rest is the four original keys.
        const stripped = stripPlants(result.plants);
        const expectedPlants: Record<string, unknown> = {};
        for (const p of design.plantPlacements) {
          const plant = catalogue.getPlant(p.plantId);
          if (!plant) continue;
          expectedPlants[plant.id] = {
            commonName: plant.commonName,
            botanicalName: plant.botanicalName,
            category: plant.category,
            form: plant.form,
          };
        }
        expect(stripped).toEqual(expectedPlants);
        for (const entry of Object.values(stripped) as Array<Record<string, unknown>>) {
          expect(sorted(Object.keys(entry))).toEqual(PLANT_OLD_KEYS);
        }

        // (c) the other fields equal values recomputed straight from the engine modules.
        expect(result.unknownPlantIds).toEqual(
          sorted([
            ...new Set(
              design.plantPlacements.map((p) => p.plantId).filter((id) => !catalogue.getPlant(id)),
            ),
          ]),
        );
        expect(result.location).toEqual(locationForPostcode(design.postcode));
        expect(result.winterShadows).toEqual(winterShadowsFor(design, YEAR));
        expect(result.beds).toEqual(
          design.beds.map((b) => ({
            id: b.id,
            name: b.name,
            summerHours: bedSunDetail(b.polygon, b.enclosureId, design, summerDate!).hours,
            winterHours: bedSunDetail(b.polygon, b.enclosureId, design, winterDate!).hours,
          })),
        );

        // (d) the new fields do not feed back: removing windows leaves the six fields identical.
        const { windows: _w, ...noWindows } = design;
        const other = checkDesign(noWindows as Design, catalogue, YEAR) as unknown as Record<string, any>;
        for (const k of SIX) expect(other[k], `field ${k}`).toEqual(result[k]);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('legacy fixture: six fields match the golden (fixed example, golden not regenerated)', () => {
    const fixture = readGolden('legacy-design.fixture.json');
    const golden = readGolden('legacy.check.golden.json');
    const design = DesignSchema.parse(fixture) as Design;
    const r = checkDesign(design, catalogue, YEAR) as unknown as Record<string, any>;

    expect(sorted(Object.keys(r))).toEqual(sorted([...OLD_KEYS, ...NEW_KEYS]));
    expect(sorted(Object.keys(golden))).toEqual(sorted([...SIX]));

    const actual: Record<string, unknown> = {};
    for (const k of SIX) actual[k] = r[k];
    actual.plants = stripPlants(r.plants);
    actual.warnings = [...r.warnings].sort(
      (a: any, b: any) =>
        cmp(String(a.plantId), String(b.plantId)) ||
        cmp(String(a.kind), String(b.kind)) ||
        cmp(String(a.message), String(b.message)),
    );
    // Same id normalisation as the golden capture (id-N in order of first appearance).
    const seen = new Map<string, string>();
    const json = JSON.stringify(actual, null, 2).replace(
      /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/g,
      (m) => {
        if (!seen.has(m)) seen.set(m, `id-${seen.size + 1}`);
        return seen.get(m)!;
      },
    );
    const normalised = JSON.parse(json) as Record<string, unknown>;
    for (const k of SIX) expect(normalised[k], `field ${k}`).toEqual(golden[k]);
  });
});
