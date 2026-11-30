// Task 20.3 (designer): the My yard concept-layout test.
// Applies one hand-written concept layout to a Draft of My_Yard with the real applyLayout, then
// checks the result with the real checkDesign and getSunMap. If a check fails, the LAYOUT is
// adjusted, never the assertions.
// Requirements: 8.8, 8.9, 8.10, 8.11, 8.12.
import { describe, expect, it } from 'vitest';
import { applyLayout } from './applyLayout.js';
import type { LayoutInput } from './applyLayout.js';
import { checkDesign } from './checkDesign.js';
import { createDraft } from './drafts.js';
import { myYard } from './fixtures/myYard.js';
import { pointInClimbableZone, structureInClimbableZone, treeInClimbableZone } from './geometry.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { isPointInPolygon } from './sun/sunHours.js';
import { getSunMap } from './sunMap.js';
import type { Design, Point } from './types.js';

const YEAR = 2025;

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

let counter = 0;
const idFactory = (): string => {
  counter += 1;
  return `11111111-1111-4111-8111-${counter.toString(16).padStart(12, '0')}`;
};

// Page convention for My_Yard (northAngle 90): right = north, left = south, top = west, bottom = east.
const conceptLayout: LayoutInput = {
  structures: [
    // Patio beside the new room, on its south (left) side, clear of the pool fence zone.
    { name: 'Patio', type: 'patio', polygon: box(2.5, 19.5, 6, 23) },
    // Louvred roof over the patio (open: no shade cast).
    { name: 'Patio roof', type: 'louvred_roof', polygon: box(2.5, 19.5, 6, 23) },
  ],
  beds: [
    // Sunny west end of the south strip (winter sun map shows 7 h here), outside the pool clear zone.
    {
      name: 'Herb bed south',
      polygon: box(5, 27.2, 6, 29.3),
      edging: 'brick',
      plants: [
        { plantId: 'thyme', count: 2 },
        { plantId: 'oregano', count: 2 },
      ],
    },
    // North strip (10 h of winter sun).
    {
      name: 'Herb bed north',
      polygon: box(18, 6, 19.6, 12),
      edging: 'brick',
      plants: [
        { plantId: 'lavender', count: 2 },
        { plantId: 'oregano', count: 3 },
      ],
    },
    // Part-sun fragrant plants beside the house's north wall, shaded in summer by a tree.
    {
      name: 'Fragrant bed',
      polygon: box(17.4, 14, 19, 20),
      edging: 'stone',
      plants: [{ plantId: 'gardenia', count: 2 }],
    },
  ],
  trees: [
    { name: 'Shade tree', position: [19.5, 17], height: 6, spread: 5, kind: 'broadleaf' },
    // Shades the kept gardenias in the front bed from the summer sun.
    { name: 'Front shade tree', position: [11, 4.4], height: 8, spread: 8, kind: 'broadleaf' },
  ],
};

describe('My yard concept layout', () => {
  const catalogue = loadCatalogue();
  const before = structuredClone(myYard);
  const draftResult = createDraft(myYard, 'My yard concept', idFactory());
  const applied = applyLayout(draftResult.design, conceptLayout, catalogue, idFactory);

  it('applies to the Draft', () => {
    expect(applied.ok, applied.ok ? '' : applied.message).toBe(true);
  });

  const draft: Design = applied.ok ? applied.design : draftResult.design;
  const check = checkDesign(draft, catalogue, YEAR);

  it('has no scorch, sulk or climbable_zone warnings', () => {
    expect(check.warnings.filter((w) => w.kind === 'scorch' || w.kind === 'sulk')).toEqual([]);
    expect(check.siteWarnings.filter((w) => w.kind === 'climbable_zone')).toEqual([]);
  });

  it('keeps the six palms and the gardenias unchanged', () => {
    const palms = (myYard.trees ?? []).filter((t) => t.kind === 'palm');
    expect(palms).toHaveLength(6);
    for (const palm of palms) {
      expect((draft.trees ?? []).find((t) => t.id === palm.id)).toEqual(palm);
    }
    const gardenias = myYard.plantPlacements.filter((p) => p.plantId === 'gardenia');
    expect(gardenias.length).toBeGreaterThan(0);
    for (const g of gardenias) {
      expect(draft.plantPlacements.find((p) => p.id === g.id)).toEqual(g);
    }
  });

  it('puts every herb bed in cells with at least 6 winter sun hours', () => {
    const herbBeds = draft.beds.filter((b) => b.name.startsWith('Herb bed'));
    expect(herbBeds).toHaveLength(2);
    const map = getSunMap(draft, 'winter', 0.5, YEAR);
    for (const bed of herbBeds) {
      const cells = map.cells.filter((c) => isPointInPolygon([c.x, c.y], bed.polygon));
      expect(cells.length, bed.name).toBeGreaterThan(0);
      for (const c of cells) expect(c.hours, `${bed.name} at ${c.x},${c.y}`).toBeGreaterThanOrEqual(6);
    }
  });

  it('keeps everything but plants under 0.9 m out of the pool clear zone', () => {
    const fence = draft.structures.find((s) => s.type === 'pool_fence')!.polygon;
    const offenders: string[] = [];
    for (const s of draft.structures) {
      if (s.type === 'pool' || s.type === 'pool_fence' || s.type === 'lawn') continue;
      if (structureInClimbableZone(s.polygon, fence)) offenders.push(s.name);
    }
    for (const b of draft.beds) {
      if (structureInClimbableZone(b.polygon, fence)) {
        // A bed is allowed only if every plant in it is under 0.9 m.
        const tall = draft.plantPlacements.filter(
          (p) => p.bedId === b.id && (catalogue.getPlant(p.plantId)?.matureHeight ?? 0) >= 0.9,
        );
        if (tall.length > 0) offenders.push(b.name);
      }
    }
    for (const t of draft.trees ?? []) {
      if (treeInClimbableZone(t.position, t.spread, fence)) offenders.push(t.name);
    }
    for (const p of draft.plantPlacements) {
      const plant = catalogue.getPlant(p.plantId);
      if (plant && plant.matureHeight >= 0.9 && pointInClimbableZone(p.position, fence)) offenders.push(plant.commonName);
    }
    expect(offenders).toEqual([]);
  });

  it('leaves the original My yard unchanged', () => {
    expect(myYard).toEqual(before);
    expect(draft.draftOf).toBe(myYard.id);
  });
});
