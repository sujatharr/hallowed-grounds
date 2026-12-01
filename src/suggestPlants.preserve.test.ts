/**
 * Preservation test for suggest_plants (designer-polish task 7). The reference below is an
 * independent re-statement of the scoring rules, so the test passes before and after the new
 * fields (recommendedCount, brisbaneNotes, edible boost) are added.
 *
 * Feature: designer-polish, Property 11: suggest_plants is backward compatible
 * **Validates: Requirements 3.5, 3.6, 3.14**
 */
import { describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { inscribedCircleDiameter } from './plants/overlap.js';
import { sunFit } from './plants/sunBand.js';
import { sunVerdicts } from './plants/sunVerdict.js';
import type { Tag } from './plants/types.js';
import { suggestPlants, suggestPlantsForFootprint } from './suggestPlants.js';
import type { PlantSuggestion } from './suggestPlants.js';
import type { Bed, Brief, Point } from './types.js';

const catalogue = loadCatalogue();
const rect = (w: number, d: number): Point[] => [
  [0, 0],
  [w, 0],
  [w, d],
  [0, d],
];

const HOURS: [number, number][] = [
  [10, 4],
  [5, 5],
  [8, 6],
  [2, 2],
  [14, 9],
];

// `fits` and `flowerColour` are the designer-fit additions; `fits` is compared separately in the reference.
const NEW_FIELDS = ['recommendedCount', 'brisbaneNotes', 'flowerColour', 'fits'];
function stripNew(s: PlantSuggestion | Record<string, unknown>): Record<string, unknown> {
  const copy: Record<string, unknown> = { ...s };
  for (const k of NEW_FIELDS) delete copy[k];
  return copy;
}

/** Reference: the rules of suggestPlantsForFootprint as they were before this spec. */
function reference(
  polygon: Point[],
  summer: number,
  winter: number,
  filters: { petSafe?: boolean; edible?: boolean },
  options: { brief?: Brief; style?: { preferredTags: Tag[]; avoidTags: Tag[] }; hasPets?: boolean; limit?: number },
): Record<string, unknown>[] {
  const diameter = inscribedCircleDiameter(polygon);
  const query: Parameters<typeof catalogue.searchPlants>[0] = {};
  if (filters.petSafe) query.petSafe = true;
  if (filters.edible) query.edible = true;
  const out: Record<string, unknown>[] = [];
  const preferred = new Set<Tag>(options.style?.preferredTags ?? []);
  const avoided = new Set<Tag>(options.style?.avoidTags ?? []);
  for (const p of catalogue.searchPlants(query)) {
    if (!(p.matureSpread <= diameter)) continue;
    const fit = sunFit(p.sun, summer, winter);
    if (fit === 'none') continue;
    if (options.hasPets && p.toxicToPets.status === 'toxic') continue;
    let score = fit === 'good' ? 100 : 50;
    const reasons: string[] = ['sun_fit'];
    if (p.tags.some((t) => preferred.has(t))) {
      score += 20;
      reasons.push('style_match');
    }
    if (p.tags.some((t) => avoided.has(t))) score -= 20;
    if (options.brief?.maintenance === 'low' && p.tags.includes('low_maintenance')) {
      score += 10;
      reasons.push('low_maintenance');
    }
    if (options.brief?.fragrance && (p.tags.includes('fragrant') || p.tags.includes('strong_scent'))) {
      score += 10;
      reasons.push('fragrant');
    }
    out.push({
      id: p.id,
      commonName: p.commonName,
      botanicalName: p.botanicalName,
      category: p.category,
      sun: p.sun,
      matureSpread: p.matureSpread,
      toxicToPets: p.toxicToPets,
      possumFavourite: p.possumFavourite,
      verified: p.verified,
      score,
      fit: { sunFit: fit, sizeFit: 'fits' },
      reasons,
      fits: sunVerdicts(p.sun, summer, winter).length === 0,
    });
  }
  // designer-fit: fitting plants first, then score, then id (strict, within each fits group).
  out.sort(
    (a, b) =>
      Number(b.fits) - Number(a.fits) ||
      (b.score as number) - (a.score as number) ||
      ((a.id as string) < (b.id as string) ? -1 : (a.id as string) > (b.id as string) ? 1 : 0),
  );
  return out.slice(0, options.limit ?? 10);
}

describe('suggestPlantsForFootprint keeps every existing field, score and order', () => {
  const briefs: (Brief | undefined)[] = [
    undefined,
    { maintenance: 'low', fragrance: true, uses: ['entertaining'] },
    { maintenance: 'medium', fragrance: false, uses: ['quiet'] },
  ];
  const styles = [undefined, { preferredTags: ['fragrant' as Tag], avoidTags: ['strong_scent' as Tag] }];

  for (const [w, d] of [[3, 2], [8, 8]] as const) {
    it(`matches the reference for a ${w} x ${d} m footprint`, () => {
      let compared = 0;
      for (const [summer, winter] of HOURS) {
        for (const brief of briefs) {
          for (const style of styles) {
            for (const hasPets of [false, true]) {
              for (const filters of [{}, { petSafe: true }, { edible: true }]) {
                const actual = suggestPlantsForFootprint(
                  { polygon: rect(w, d), summerHours: summer, winterHours: winter },
                  catalogue,
                  { ...filters, ...(brief ? { brief } : {}), ...(style ? { style } : {}), hasPets, limit: 50 },
                ).map(stripNew);
                const expected = reference(rect(w, d), summer, winter, filters, {
                  ...(brief ? { brief } : {}),
                  ...(style ? { style } : {}),
                  hasPets,
                  limit: 50,
                }).map(stripNew);
                expect(actual).toEqual(expected);
                compared += actual.length;
              }
            }
          }
        }
      }
      expect(compared).toBeGreaterThan(0);
    });
  }
});

describe('suggestPlants for a bed is unchanged', () => {
  const bed: Bed = { id: 'b', name: 'Bed', polygon: rect(6, 4), surface: 'mulch' };

  it('returns no recommendedCount, reasons or notes, and at most 10 plants', () => {
    for (const [summer, winter] of HOURS) {
      const list = suggestPlants(bed, summer, winter, catalogue, {});
      expect(list.length).toBeLessThanOrEqual(10);
      for (const s of list) {
        expect(Object.keys(s).sort()).toEqual(
          [
            'botanicalName',
            'category',
            'commonName',
            'fit',
            'fits',
            'id',
            'matureSpread',
            'possumFavourite',
            'score',
            'sun',
            'toxicToPets',
            'verified',
          ].sort(),
        );
      }
    }
  });

  it('ranks by score then id, with good fits at 100 and marginal at 50', () => {
    const list = suggestPlants(bed, 8, 6, catalogue, {});
    expect(list.length).toBeGreaterThan(0);
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1]!;
      const b = list[i]!;
      expect(a.score > b.score || (a.score === b.score && a.id <= b.id)).toBe(true);
    }
    for (const s of list) expect([100, 50]).toContain(s.score);
  });
});
