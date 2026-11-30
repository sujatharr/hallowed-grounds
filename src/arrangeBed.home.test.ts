import { describe, expect, it } from 'vitest';
import { arrangeBed } from './arrangeBed.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { compassToPage } from './sun/pageDirection.js';
import type { Design } from './types.js';

// Real "Home" design data (northAngle 90): Lily pilly bed, 3 x 3 m, with basil and boston_fern.
const BED_ID = 'b5e388dc-4b25-4b66-bd85-0c0ff5a94068';
const home = {
  id: '8195d20b-b4fa-413e-a4fb-3171528ec15b',
  name: 'Home',
  postcode: '0000',
  northAngle: 90,
  lotBoundary: [[0, 0], [10, 0], [10, 30], [0, 30]],
  structures: [
    {
      id: '10d74e36-4f71-4590-88d0-d93b010a8f12',
      name: 'Lily pilly bed netted enclosure',
      type: 'netted_enclosure',
      polygon: [[0.7, 19.7], [4.3, 19.7], [4.3, 23.3], [0.7, 23.3]],
      height: 2,
    },
  ],
  beds: [
    {
      id: BED_ID,
      name: 'Lily pilly bed',
      polygon: [[1, 20], [4, 20], [4, 23], [1, 23]],
      surface: 'mulch',
      enclosureId: '10d74e36-4f71-4590-88d0-d93b010a8f12',
    },
  ],
  plantPlacements: [
    { id: '0cbfa441-983f-46d6-90b8-68789cf41294', plantId: 'basil', bedId: BED_ID, position: [1.51, 21.778], spread: 0.4 },
    { id: '1da1b2d4-cd1d-41e9-ba28-708e87d927c1', plantId: 'boston_fern', bedId: BED_ID, position: [1.51, 22.49], spread: 1 },
  ],
} as unknown as Design;

describe('arrangeBed on the Home design (northAngle 90)', () => {
  it('centres the rows in the bed, tallest toward the south (page-left) edge', () => {
    const catalogue = loadCatalogue();
    const heights: Record<string, number> = {};
    for (const p of home.plantPlacements) heights[p.plantId] = catalogue.getPlant(p.plantId)?.matureHeight ?? 0;
    const rad = (compassToPage(180, home.northAngle) * Math.PI) / 180;
    const r = arrangeBed(home, BED_ID, heights, [Math.sin(rad), Math.cos(rad)]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const out = r.design.plantPlacements;
    const moved = out.some((p, i) => p.position[0] !== home.plantPlacements[i].position[0] || p.position[1] !== home.plantPlacements[i].position[1]);
    expect(moved).toBe(true);
    // South is page-left (x = 1), so the single row runs up/down the page on the bed's centreline x = 2.5.
    const fern = out.find((p) => p.plantId === 'boston_fern')!;
    const basil = out.find((p) => p.plantId === 'basil')!;
    expect(fern.position[0]).toBeCloseTo(2.5, 3);
    expect(basil.position[0]).toBeCloseTo(2.5, 3);
    // Equal gaps along the row: top wall (y 23) to fern, fern to basil, basil to bottom wall (y 20).
    const top = 23 - (fern.position[1] + 0.5);
    const mid = fern.position[1] - 0.5 - (basil.position[1] + 0.2);
    const bottom = basil.position[1] - 0.2 - 20;
    expect(mid).toBeCloseTo(top, 2);
    expect(bottom).toBeCloseTo(top, 2);
  });
});
