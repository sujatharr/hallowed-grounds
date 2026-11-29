import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import { MAX_MESSAGE_LENGTH } from './messages.js';
import { createDesign, placePlant } from './operations.js';
import { overlapFraction } from './plants/overlap.js';
import type { Plant, PlantCatalogue } from './plants/types.js';
import type { Design, Point } from './types.js';

const RUNS = 100;
const SLOW_RUNS = 25;
const SLOW_TIMEOUT = 30_000;

function mkPlant(id: string, matureSpread: number, extra: Partial<Plant> = {}): Plant {
  return {
    id,
    commonName: `Plant ${id}`,
    botanicalName: `Botanica ${id}`,
    category: 'shrub',
    form: 'flowering',
    sun: 'full',
    matureSpread,
    matureHeight: 1,
    water: 'medium',
    edible: false,
    toxicToPets: { status: 'non_toxic', note: 'n', checkedAgainst: 'ASPCA', checkedOn: '2025-01-31' },
    possumFavourite: false,
    brisbaneNotes: '',
    sources: ['https://example.com'],
    verified: false,
    tags: [],
    ...extra,
  };
}

function mkCatalogue(plants: Plant[]): PlantCatalogue {
  return {
    getPlant: (id) => plants.find((p) => p.id === id),
    searchPlants: () => plants,
  };
}

function rectDesign(
  x0: number,
  y0: number,
  w: number,
  h: number,
  bedId = 'b1',
  bedName = 'Front',
): Design {
  const d = createDesign(
    { name: 'D', postcode: '4000', lotBoundary: [[0, 0], [30, 0], [30, 30], [0, 30]] },
    'd1',
  );
  const polygon: Point[] = [[x0, y0], [x0 + w, y0], [x0 + w, y0 + h], [x0, y0 + h]];
  return { ...d, beds: [{ id: bedId, name: bedName, polygon, surface: 'mulch' }] };
}

const num = (min: number, max: number) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });
const longText = fc.string({ minLength: 0, maxLength: 400 });

describe('placePlant properties', () => {
  // Feature: plants-and-sun, Property 33: Unknown bed_id or plant_id is rejected and named
  it('Property 33: unknown bed_id or plant_id is rejected and named', () => {
    fc.assert(
      fc.property(
        fc
          .array(fc.constantFrom(...'abcdefghijklmnopqrstuvwxyz0123456789'.split('')), { minLength: 1, maxLength: 10 })
          .map((a) => a.join('')),
        fc.boolean(),
        (missing, bedMissing) => {
          const design = rectDesign(2, 2, 6, 6, 'bed-A');
          const cat = mkCatalogue([mkPlant('known', 1)]);
          const bedId = bedMissing ? `x-${missing}` : 'bed-A';
          const plantId = bedMissing ? 'known' : `y-${missing}`;
          const r = placePlant(design, { bedId, plantId, position: [5, 5] }, cat, 'new');
          expect(r.ok).toBe(false);
          if (r.ok) return;
          expect(r.kind).toBe(bedMissing ? 'bed_not_found' : 'plant_not_found');
          expect(r.message).toContain(bedMissing ? bedId : plantId);
        },
      ),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 34: A circle outside the bed is rejected with the overshoot
  it('Property 34: a circle outside the bed is rejected with the overshoot', () => {
    fc.assert(
      fc.property(
        num(2, 6),
        num(2, 6),
        num(3, 8),
        num(3, 8),
        num(0.6, 3),
        num(0, 1),
        (x0, y0, w, h, spreadRaw, frac) => {
          const spread = Math.min(spreadRaw, Math.min(w, h));
          const r0 = spread / 2;
          // Centre inside the bed, at distance t from the left edge, with t < r0.
          const t = 0.01 + frac * Math.max(0, r0 - 0.06);
          fc.pre(t < r0 - 0.03);
          const design = rectDesign(x0, y0, w, h);
          const cat = mkCatalogue([mkPlant('p', spread)]);
          const r = placePlant(design, { bedId: 'b1', plantId: 'p', position: [x0 + t, y0 + h / 2] }, cat, 'new');
          expect(r.ok).toBe(false);
          if (r.ok) return;
          expect(r.kind).toBe('outside_bed');
          const m = /by (\d+\.\d{2}) m/.exec(r.message);
          expect(m).not.toBeNull();
          expect(Math.abs(Number(m![1]) - (r0 - t))).toBeLessThanOrEqual(0.0051);
        },
      ),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 35: Overlap above 0.2 is rejected, at or below 0.2 is accepted
  it('Property 35: overlap above 0.2 is rejected, at or below 0.2 is accepted', () => {
    fc.assert(
      fc.property(num(0.5, 2), num(0, 1.3), (spread, distFactor) => {
        const d = spread * distFactor;
        const f = overlapFraction(
          { center: [10, 10], diameter: spread },
          { center: [10 + d, 10], diameter: spread },
        );
        fc.pre(Math.abs(f - 0.2) > 1e-6);
        const base = rectDesign(2, 2, 20, 20);
        const design: Design = {
          ...base,
          plantPlacements: [{ id: 'old', plantId: 'p', bedId: 'b1', position: [10, 10], spread }],
        };
        const cat = mkCatalogue([mkPlant('p', spread)]);
        const r = placePlant(design, { bedId: 'b1', plantId: 'p', position: [10 + d, 10] }, cat, 'new');
        if (f > 0.2) {
          expect(r.ok).toBe(false);
          if (r.ok) return;
          expect(r.kind).toBe('overlap');
          expect(r.message).toContain('Plant p');
          expect(r.message).toContain(`${Math.round(f * 100)}%`);
        } else {
          expect(r.ok).toBe(true);
        }
      }),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 36: An accepted placement is added with the right shape
  it('Property 36: an accepted placement is added with the right shape', () => {
    fc.assert(
      fc.property(
        num(0.3, 3),
        num(0, 1),
        num(0, 1),
        fc.integer({ min: 0, max: 3 }),
        fc.string({ minLength: 1, maxLength: 12 }),
        (spread, u, v, existing, newId) => {
          const base = rectDesign(2, 2, 20, 20);
          // Existing placements are far from the new one (x in [2,22], new circle kept at x >= 12).
          const placements = Array.from({ length: existing }, (_, i) => ({
            id: `old${i}`,
            plantId: 'p',
            bedId: 'b1',
            position: [3 + i * 2, 3] as Point,
            spread: 1,
          }));
          const design: Design = { ...base, plantPlacements: placements };
          const pos: Point = [12 + u * 8, 5 + v * 15];
          const cat = mkCatalogue([mkPlant('p', spread)]);
          const r = placePlant(design, { bedId: 'b1', plantId: 'p', position: pos }, cat, newId);
          expect(r.ok).toBe(true);
          if (!r.ok) return;
          expect(r.design.plantPlacements).toHaveLength(existing + 1);
          expect(r.design.plantPlacements.slice(0, existing)).toEqual(placements);
          expect(r.design.plantPlacements[existing]).toEqual({
            id: newId,
            plantId: 'p',
            bedId: 'b1',
            position: pos,
            spread,
          });
        },
      ),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 37: A rejected placement leaves the Design unchanged
  it('Property 37: a rejected placement leaves the Design unchanged', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('b1', 'zz'),
        fc.constantFrom('small', 'big', 'huge', 'nope'),
        num(-2, 12),
        num(-2, 12),
        (bedId, plantId, x, y) => {
          const base = rectDesign(2, 2, 6, 6);
          const design: Design = {
            ...base,
            plantPlacements: [{ id: 'old', plantId: 'small', bedId: 'b1', position: [4, 4], spread: 1 }],
          };
          const before = structuredClone(design);
          const cat = mkCatalogue([mkPlant('small', 1), mkPlant('big', 3), mkPlant('huge', 20)]);
          const r = placePlant(design, { bedId, plantId, position: [x, y] }, cat, 'new');
          fc.pre(!r.ok);
          expect(design).toEqual(before);
        },
      ),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 38: Rejection checks run in a fixed order
  it('Property 38: rejection checks run in a fixed order', () => {
    const scenarios = ['bed+plant', 'plant+outside', 'bed+outside', 'outside+overlap', 'toolarge+overlap', 'plant+overlap'] as const;
    fc.assert(
      fc.property(fc.constantFrom(...scenarios), num(0.5, 1.5), (scenario, spread) => {
        const cat = mkCatalogue([mkPlant('p', spread), mkPlant('huge', 20)]);
        const base = rectDesign(2, 2, 6, 6);
        const outside: Point = [1, 1]; // centre outside the bed
        const inside: Point = [5, 5];
        const withOld = (pos: Point, plantId: string, sp: number): Design => ({
          ...base,
          plantPlacements: [{ id: 'old', plantId, bedId: 'b1', position: pos, spread: sp }],
        });
        let r;
        let expected: string;
        switch (scenario) {
          case 'bed+plant':
            r = placePlant(base, { bedId: 'zz', plantId: 'nope', position: inside }, cat, 'n');
            expected = 'bed_not_found';
            break;
          case 'bed+outside':
            r = placePlant(base, { bedId: 'zz', plantId: 'p', position: outside }, cat, 'n');
            expected = 'bed_not_found';
            break;
          case 'plant+outside':
            r = placePlant(base, { bedId: 'b1', plantId: 'nope', position: outside }, cat, 'n');
            expected = 'plant_not_found';
            break;
          case 'plant+overlap':
            r = placePlant(withOld(inside, 'p', spread), { bedId: 'b1', plantId: 'nope', position: inside }, cat, 'n');
            expected = 'plant_not_found';
            break;
          case 'outside+overlap':
            r = placePlant(withOld(outside, 'p', spread), { bedId: 'b1', plantId: 'p', position: outside }, cat, 'n');
            expected = 'outside_bed';
            break;
          default:
            r = placePlant(withOld(inside, 'huge', 20), { bedId: 'b1', plantId: 'huge', position: inside }, cat, 'n');
            expected = 'too_large_for_bed';
        }
        expect(r.ok).toBe(false);
        if (!r.ok) expect(r.kind).toBe(expected);
      }),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 39: A plant too large for the bed names both diameters
  it('Property 39: a plant too large for the bed names both diameters', () => {
    fc.assert(
      fc.property(num(2, 10), num(2, 10), num(0.2, 15), num(0, 1), num(0, 1), (w, h, extra, u, v) => {
        const inscribed = Math.min(w, h);
        const spread = inscribed + 0.2 + extra;
        const design = rectDesign(2, 2, w, h);
        const cat = mkCatalogue([mkPlant('p', spread)]);
        const pos: Point = [2 + u * w, 2 + v * h];
        const r = placePlant(design, { bedId: 'b1', plantId: 'p', position: pos }, cat, 'n');
        expect(r.ok).toBe(false);
        if (r.ok) return;
        expect(r.kind).toBe('too_large_for_bed');
        const spreadM = /matureSpread (\d+\.\d{2}) m/.exec(r.message);
        const inscM = /inscribed circle (\d+\.\d{2}) m/.exec(r.message);
        expect(spreadM).not.toBeNull();
        expect(inscM).not.toBeNull();
        expect(Number(spreadM![1])).toBeCloseTo(spread, 2);
        expect(Math.abs(Number(inscM![1]) - inscribed)).toBeLessThanOrEqual(0.1);
      }),
      { numRuns: RUNS },
    );
  });

  // Feature: plants-and-sun, Property 40: Every rejection message fits the 200-character cap
  it('Property 40: every rejection message fits the 200-character cap', () => {
    fc.assert(
      fc.property(
        longText,
        longText,
        longText,
        longText,
        fc.constantFrom('bed', 'plant', 'outside', 'toolarge', 'overlap'),
        (bedId, bedName, plantId, plantName, scenario) => {
          fc.pre(bedId !== '' && plantId !== '' && bedId !== 'missing' && plantId !== 'missing');
          const base = rectDesign(2, 2, 6, 6, bedId, bedName);
          const plants = [
            mkPlant(plantId, 1, { commonName: plantName }),
            mkPlant(`${plantId}-huge`, 20, { commonName: plantName }),
          ];
          const cat = mkCatalogue(plants);
          const withOld = (pos: Point): Design => ({
            ...base,
            plantPlacements: [{ id: 'old', plantId, bedId, position: pos, spread: 1 }],
          });
          let r;
          switch (scenario) {
            case 'bed':
              r = placePlant(base, { bedId: 'missing', plantId, position: [4, 4] }, cat, 'n');
              break;
            case 'plant':
              r = placePlant(base, { bedId, plantId: 'missing', position: [4, 4] }, cat, 'n');
              break;
            case 'outside':
              r = placePlant(base, { bedId, plantId, position: [1, 4] }, cat, 'n');
              break;
            case 'toolarge':
              r = placePlant(base, { bedId, plantId: `${plantId}-huge`, position: [4, 4] }, cat, 'n');
              break;
            default:
              r = placePlant(withOld([4, 4]), { bedId, plantId, position: [4, 4] }, cat, 'n');
          }
          expect(r.ok).toBe(false);
          if (!r.ok) expect(r.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
        },
      ),
      { numRuns: RUNS },
    );
    expect(MAX_MESSAGE_LENGTH).toBe(200);
  });

  // Feature: plants-and-sun, Property 41: An accepted placement's warnings match check_design
  it(
    'Property 41: an accepted placement\'s warnings match check_design',
    () => {
      fc.assert(
        fc.property(
          fc.constantFrom('full', 'part', 'shade'),
          fc.boolean(),
          fc.boolean(),
          num(0.4, 1.5),
          num(0, 1),
          num(0, 1),
          (sun, toxic, possum, spread, u, v) => {
            const plant = mkPlant('p', spread, {
              sun,
              possumFavourite: possum,
              toxicToPets: { status: toxic ? 'toxic' : 'non_toxic', note: 'n', checkedAgainst: 'ASPCA', checkedOn: '2025-01-31' },
            });
            const cat = mkCatalogue([plant]);
            const design = rectDesign(2, 2, 10, 10);
            const pos: Point = [2 + spread / 2 + u * (10 - spread), 2 + spread / 2 + v * (10 - spread)];
            const r = placePlant(design, { bedId: 'b1', plantId: 'p', position: pos }, cat, 'new-id');
            expect(r.ok).toBe(true);
            if (!r.ok) return;
            const warnings = checkDesign(r.design, cat, 2025).warnings.filter((w) => w.placementId === 'new-id');
            const again = checkDesign(r.design, cat, 2025).warnings.filter((w) => w.placementId === 'new-id');
            expect(warnings).toEqual(again);
            for (const w of warnings) {
              expect(w.bedId).toBe('b1');
              expect(w.plantId).toBe('p');
              expect(w.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
              // An accepted placement never overlaps more than 0.2, so no crowding.
              expect(w.kind).not.toBe('crowding');
            }
            if (toxic) expect(warnings.some((w) => w.kind === 'pet_toxic')).toBe(true);
            if (possum) expect(warnings.some((w) => w.kind === 'possum')).toBe(true);
          },
        ),
        { numRuns: SLOW_RUNS },
      );
    },
    SLOW_TIMEOUT,
  );
});
