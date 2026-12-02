/**
 * final-touches task 7: apply_layout adds `notes` for under-planted beds.
 * - fullness = sum over the bed's plant types of (count / recommendedCount for that plant in that bed)
 * - one note per bed when fullness < 0.6 ("<bed>" is about <percent>% planted; top it up to fill the bed.)
 * - a note is not a failure; with no note the result has no `notes` key at all
 *
 * Feature: final-touches
 * **Validates: Requirements 6.1 to 6.7, 7.11, 7.12, 7.13, 7.14**
 */
import { describe, expect, it } from 'vitest';
import { UNDER_PLANTED_SHARE, applyLayout } from './applyLayout.js';
import type { LayoutInput } from './applyLayout.js';
import { newDesignId } from './ids.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { recommendedCount } from './plantFit.js';
import { compassToPage } from './sun/pageDirection.js';
import type { Design, Point } from './types.js';

const DRAFT_ID = '9f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a09';
const ORIGINAL_ID = 'af1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a0a';
const YEAR = new Date().getFullYear();
const catalogue = loadCatalogue();

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const makeDraft = (): Design =>
  ({
    id: DRAFT_ID,
    name: 'Draft',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: box(0, 0, 20, 20),
    structures: [{ id: 'st-house', name: 'House', type: 'house', polygon: box(2, 2, 6, 6), height: 4 }],
    beds: [],
    plantPlacements: [],
    trees: [],
    hasPets: false,
    draftOf: ORIGINAL_ID,
  }) as unknown as Design;

/** A 3 m by 1.5 m bed. */
const BED: Point[] = box(8, 15, 11, 16.5);
const southVector = (): Point => {
  const rad = (compassToPage(180, 0) * Math.PI) / 180;
  return [Math.sin(rad), Math.cos(rad)];
};
const recFor = (plantId: string): number => recommendedCount(BED, catalogue.getPlant(plantId)!.matureSpread, southVector());

/** Every plant with its recommended count for BED. */
const plants = catalogue.searchPlants({}).map((p) => ({ id: p.id, spread: p.matureSpread, rec: recFor(p.id) }));

/** `userRequested` is set on every plant so the sun guard never rejects a layout in these tests. */
const layoutWith = (...entries: { plantId: string; count: number }[]): LayoutInput => ({
  beds: [{ name: 'Herb bed', polygon: BED, plants: entries.map((e) => ({ ...e, userRequested: true })) }],
});
const apply = (layout: LayoutInput) => applyLayout(makeDraft(), layout, catalogue, newDesignId, YEAR);
const noteFor = (percent: number) => `"Herb bed" is about ${percent}% planted; top it up to fill the bed.`;

describe('under-planted bed notes', () => {
  it('uses a 60% share', () => {
    expect(UNDER_PLANTED_SHARE).toBe(0.6);
  });

  it('gives a sparse single-plant bed (3 plants where 7 or more are recommended) one note', () => {
    const plant = plants.find((p) => p.rec >= 7);
    expect(plant, 'a plant with a recommended count of 7 or more').toBeDefined();
    const r = apply(layoutWith({ plantId: plant!.id, count: 3 }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.notes).toEqual([noteFor(Math.round((3 / plant!.rec) * 100))]);
  });

  it('gives a bed planted at the recommended count no note', () => {
    const plant = plants.find((p) => p.rec >= 2)!;
    const r = apply(layoutWith({ plantId: plant.id, count: plant.rec }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect('notes' in r).toBe(false);
  });

  it('gives a mixed bed at half of each plant\'s recommended count no note', () => {
    // Two plants of the same spread have the same recommended count, so half of each fits together.
    let pair: [string, string, number] | undefined;
    for (const a of plants) {
      if (a.rec < 4 || a.rec % 2 !== 0) continue;
      const b = plants.find((p) => p.id !== a.id && p.spread === a.spread && p.rec === a.rec);
      if (b) {
        pair = [a.id, b.id, a.rec];
        break;
      }
    }
    expect(pair, 'two plants with the same spread and an even recommended count of 4 or more').toBeDefined();
    const [a, b, rec] = pair!;
    const r = apply(layoutWith({ plantId: a, count: rec / 2 }, { plantId: b, count: rec / 2 }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect('notes' in r).toBe(false);
  });

  it('gives a bed at exactly 60% no note, and a bed just under 60% one note', () => {
    const plant = plants.find((p) => p.rec >= 5 && p.rec % 5 === 0);
    expect(plant, 'a plant with a recommended count that is a multiple of 5').toBeDefined();
    const exact = (3 * plant!.rec) / 5;
    const atSixty = apply(layoutWith({ plantId: plant!.id, count: exact }));
    expect(atSixty.ok).toBe(true);
    if (!atSixty.ok) return;
    expect('notes' in atSixty).toBe(false);

    const under = apply(layoutWith({ plantId: plant!.id, count: exact - 1 }));
    expect(under.ok).toBe(true);
    if (!under.ok) return;
    expect(under.notes).toEqual([noteFor(Math.round(((exact - 1) / plant!.rec) * 100))]);
  });

  it('still applies a layout that has a note', () => {
    const plant = plants.find((p) => p.rec >= 7)!;
    const r = apply(layoutWith({ plantId: plant.id, count: 3 }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.notes?.length).toBe(1);
    expect(r.design.beds.map((b) => b.name)).toContain('Herb bed');
    expect(r.design.plantPlacements.filter((p) => p.plantId === plant.id)).toHaveLength(3);
  });

  it('gives one note per under-planted bed, in bed order', () => {
    const plant = plants.find((p) => p.rec >= 7)!;
    const second: Point[] = box(8, 17.5, 11, 19);
    const layout: LayoutInput = {
      beds: [
        { name: 'Herb bed', polygon: BED, plants: [{ plantId: plant.id, count: 3, userRequested: true }] },
        { name: 'Second bed', polygon: second, plants: [{ plantId: plant.id, count: 3, userRequested: true }] },
      ],
    };
    const r = apply(layout);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.notes).toHaveLength(2);
    expect(r.notes![0]).toContain('"Herb bed"');
    expect(r.notes![1]).toContain('"Second bed"');
  });
});

describe('a result with no under-planted bed is unchanged', () => {
  it('has no notes key and the same keys as before this check existed', () => {
    const plant = plants.find((p) => p.rec >= 2)!;
    const r = apply(layoutWith({ plantId: plant.id, count: plant.rec }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect('notes' in r).toBe(false);
    expect(Object.keys(r)).toEqual(['ok', 'design']);
    expect(JSON.stringify(r)).toBe(JSON.stringify({ ok: true, design: r.design }));
  });

  it('has no notes key for a layout with no plants', () => {
    const r = apply({ beds: [{ name: 'Herb bed', polygon: BED }] });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect('notes' in r).toBe(false);
  });

  it('has no notes key on a rejected layout', () => {
    const r = apply({ beds: [{ name: 'Outside bed', polygon: box(30, 30, 33, 31.5) }] });
    expect(r.ok).toBe(false);
    expect('notes' in r).toBe(false);
  });
});
