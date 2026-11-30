/**
 * Preservation test for apply_layout (designer-polish task 9). A layout whose plants all suit
 * their bed gives the same result with and without the new sun guard: it is accepted, the beds,
 * plants and edging are added, and the input Draft is not changed.
 *
 * Feature: designer-polish
 * **Validates: Requirements 15.12, 15.13, 18.1**
 */
import { describe, expect, it } from 'vitest';
import { applyLayout } from './applyLayout.js';
import type { LayoutInput } from './applyLayout.js';
import { checkDesign } from './checkDesign.js';
import { createDraft } from './drafts.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import type { Design, Point } from './types.js';

const YEAR = 2025;
const catalogue = loadCatalogue();
const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

let n = 0;
const idFactory = (): string => {
  n += 1;
  return `22222222-2222-4222-8222-${n.toString(16).padStart(12, '0')}`;
};

const source: Design = {
  id: '33333333-3333-4333-8333-000000000001',
  name: 'Open lot',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: box(0, 0, 12, 12),
  structures: [],
  beds: [],
  plantPlacements: [],
};

/** A plant that checkDesign does not warn about in a bed of an open lot. */
function sunnyPlantId(): string {
  const probe = (plantId: string): boolean => {
    const d: Design = {
      ...source,
      beds: [{ id: 'b', name: 'B', polygon: box(2, 2, 6, 6), surface: 'mulch' }],
      plantPlacements: [{ id: 'p', plantId, bedId: 'b', position: [4, 4], spread: 0.5 }],
    };
    return !checkDesign(d, catalogue, YEAR).warnings.some((w) => w.kind === 'scorch' || w.kind === 'sulk');
  };
  const found = catalogue.searchPlants({}).find((p) => p.matureSpread <= 1 && probe(p.id));
  if (!found) throw new Error('no suitable plant');
  return found.id;
}

describe('apply_layout still accepts a layout whose plants suit their beds', () => {
  const draft = createDraft(source, 'Draft', idFactory()).design;
  const before = structuredClone(draft);
  const plantId = sunnyPlantId();
  const layout: LayoutInput = {
    structures: [{ name: 'Patio', type: 'patio', polygon: box(8, 1, 11, 4) }],
    beds: [{ name: 'Bed', polygon: box(1, 1, 6, 6), edging: 'brick', plants: [{ plantId, count: 3 }] }],
  };
  const result = applyLayout(draft, layout, catalogue, idFactory, YEAR);

  it('is accepted', () => {
    expect(result.ok, result.ok ? '' : result.message).toBe(true);
  });

  it('adds the patio, the edged bed and three plants', () => {
    if (!result.ok) return;
    expect(result.design.structures.map((s) => s.name)).toEqual(['Patio']);
    expect(result.design.beds.length).toBe(1);
    expect(result.design.beds[0]!.edging).toBe('brick');
    expect(result.design.plantPlacements.length).toBe(3);
    expect(result.design.plantPlacements.every((p) => p.plantId === plantId)).toBe(true);
  });

  it('leaves the input Draft unchanged', () => {
    expect(draft).toEqual(before);
  });

  it('gives no scorch or sulk warning on the result, so the guard has nothing to reject', () => {
    if (!result.ok) return;
    const warnings = checkDesign(result.design, catalogue, YEAR).warnings;
    expect(warnings.filter((w) => w.kind === 'scorch' || w.kind === 'sulk')).toEqual([]);
  });

  it('still refuses a design that is not a Draft', () => {
    const r = applyLayout(source, layout, catalogue, idFactory, YEAR);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe('not_a_draft');
  });

  it('still rejects a bed that overlaps a structure with the old failure message', () => {
    const r = applyLayout(
      draft,
      {
        structures: [{ name: 'House', type: 'house', polygon: box(1, 1, 5, 5) }],
        beds: [{ name: 'Bed', polygon: box(2, 2, 4, 4) }],
      },
      catalogue,
      idFactory,
      YEAR,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe('invalid_layout');
  });
});
