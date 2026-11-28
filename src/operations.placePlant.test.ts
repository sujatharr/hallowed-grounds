import { describe, expect, it } from 'vitest';
import { createDesign, placePlant } from './operations.js';
import type { Design, Point } from './types.js';
import type { Plant, PlantCatalogue } from './plants/types.js';

const mk = (id: string, matureSpread: number): Plant =>
  ({ id, commonName: `Plant ${id}`, matureSpread }) as Plant;
const plants = [mk('small', 1), mk('big', 3), mk('huge', 20)];
const catalogue: PlantCatalogue = {
  getPlant: (id) => plants.find((p) => p.id === id),
  searchPlants: () => plants,
};

const square: Point[] = [[2, 2], [6, 2], [6, 6], [2, 6]];
function base(): Design {
  const d = createDesign(
    { name: 'D', postcode: '4000', lotBoundary: [[0, 0], [10, 0], [10, 10], [0, 10]] },
    'd1',
  );
  return { ...d, beds: [{ id: 'b1', name: 'Front', polygon: square, surface: 'mulch' }] };
}
const place = (d: Design, plantId: string, position: Point, bedId = 'b1') =>
  placePlant(d, { bedId, plantId, position }, catalogue, 'p-new');

describe('placePlant', () => {
  it('rejects unknown bed, then unknown plant', () => {
    const r = place(base(), 'nope', [4, 4], 'zz');
    expect(r).toMatchObject({ ok: false, kind: 'bed_not_found' });
    expect((r as { message: string }).message).toContain('b1');
    expect(place(base(), 'nope', [4, 4])).toMatchObject({ ok: false, kind: 'plant_not_found' });
  });

  it('rejects a circle poking out, stating overshoot to 2 dp', () => {
    const r = place(base(), 'small', [2.25, 4]);
    expect(r).toMatchObject({ ok: false, kind: 'outside_bed' });
    expect((r as { message: string }).message).toMatch(/Front.*0\.25 m/);
  });

  it('rejects a centre outside the bed', () => {
    expect(place(base(), 'small', [1, 4])).toMatchObject({ ok: false, kind: 'outside_bed' });
  });

  it('rejects a plant larger than the bed', () => {
    const r = place(base(), 'huge', [4, 4]);
    expect(r).toMatchObject({ ok: false, kind: 'too_large_for_bed' });
    expect((r as { message: string }).message).toContain('20.00');
    expect((r as { message: string }).message).toContain('4.00');
  });

  it('accepts a circle touching the boundary and uses matureSpread', () => {
    const r = place(base(), 'small', [2.5, 4]);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.design.plantPlacements[0]).toMatchObject({ id: 'p-new', spread: 1, bedId: 'b1' });
  });

  it('rejects overlap above 20% and accepts up to it', () => {
    const first = place(base(), 'small', [4, 4]);
    if (!first.ok) throw new Error('setup');
    const bad = place(first.design, 'small', [4.2, 4]);
    expect(bad).toMatchObject({ ok: false, kind: 'overlap' });
    expect((bad as { message: string }).message).toMatch(/Plant small.*%/);
    expect(place(first.design, 'small', [5, 4]).ok).toBe(true);
  });

  it('keeps messages within 200 characters', () => {
    const d = base();
    d.beds[0].name = 'x'.repeat(500);
    const r = place(d, 'small', [1, 4]);
    expect(r.ok).toBe(false);
    expect((r as { message: string }).message.length).toBeLessThanOrEqual(200);
    const r2 = place(d, 'nope', [4, 4], 'y'.repeat(500));
    expect((r2 as { message: string }).message.length).toBeLessThanOrEqual(200);
  });
});
