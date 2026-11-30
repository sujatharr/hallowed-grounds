/**
 * Feature: designer-polish, Property 12: edible boost applies once
 * **Validates: Requirements 3.10, 3.11, 3.13**
 */
import { describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { BOOST_EDIBLE, REASON_CODES, suggestPlantsForFootprint } from './suggestPlants.js';
import type { Brief, Point } from './types.js';

const catalogue = loadCatalogue();
const rect = (w: number, d: number): Point[] => [
  [0, 0],
  [w, 0],
  [w, d],
  [0, d],
];
const footprint = { polygon: rect(4, 3), summerHours: 8, winterHours: 6 };

function scores(brief: Brief | undefined) {
  const list = suggestPlantsForFootprint(footprint, catalogue, { limit: 200, ...(brief ? { brief } : {}) });
  return new Map(list.map((s) => [s.id, s]));
}

const base = scores({ maintenance: 'medium', uses: ['entertaining'] });

describe('edible boost', () => {
  it('lists edible as a reason code', () => {
    expect(REASON_CODES).toContain('edible');
    expect(BOOST_EDIBLE).toBe(15);
  });

  for (const uses of [['vegetables'], ['herbs'], ['vegetables', 'herbs'], ['Entertaining', 'Herbs']]) {
    it(`raises each edible plant by exactly ${BOOST_EDIBLE} once when uses is ${JSON.stringify(uses)}`, () => {
      const boosted = scores({ maintenance: 'medium', uses });
      let edibleSeen = 0;
      for (const [id, s] of boosted) {
        const before = base.get(id)!;
        const edible = catalogue.getPlant(id)!.edible;
        if (edible) {
          edibleSeen += 1;
          expect(s.score).toBe(before.score + BOOST_EDIBLE);
          expect(s.reasons).toContain('edible');
          expect(s.reasons!.filter((r) => r === 'edible').length).toBe(1);
        } else {
          expect(s.score).toBe(before.score);
          expect(s.reasons).not.toContain('edible');
        }
      }
      expect(edibleSeen).toBeGreaterThan(0);
    });
  }

  it('changes nothing when uses holds neither vegetables nor herbs', () => {
    const plain = scores({ maintenance: 'medium', uses: ['quiet', 'play'] });
    expect([...plain.entries()].map(([id, s]) => [id, s.score, s.reasons])).toEqual(
      [...base.entries()].map(([id, s]) => [id, s.score, s.reasons]),
    );
  });

  it('changes nothing with no brief or no uses', () => {
    const none = scores(undefined);
    for (const s of none.values()) expect(s.reasons).not.toContain('edible');
    const noUses = scores({ maintenance: 'medium' });
    for (const [id, s] of noUses) expect(s.score).toBe(none.get(id)!.score);
  });

  it('puts at least as many edible plants in the default top 10 as before the boost', () => {
    const polygon = rect(3, 2);
    const count = (brief: Brief): number =>
      suggestPlantsForFootprint({ polygon, summerHours: 8, winterHours: 6 }, catalogue, { brief }).filter(
        (s) => catalogue.getPlant(s.id)!.edible,
      ).length;
    const before = count({ maintenance: 'medium', uses: ['entertaining'] });
    const after = count({ maintenance: 'medium', uses: ['vegetables'] });
    expect(after).toBeGreaterThanOrEqual(before);
    expect(after).toBeGreaterThan(0);
  });
});
