import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { newDesignId } from './ids.js';
import { DesignSchema } from './schema.js';
import { DesignStore } from './store.js';
import type { Point } from './types.js';

// `+ 0` turns -0 into 0, which JSON cannot preserve.
const num = (min: number, max: number) => fc.double({ min, max, noNaN: true }).map((n) => n + 0);
const point: fc.Arbitrary<Point> = fc.tuple(num(-1000, 1000), num(-1000, 1000));
const polygon = fc.array(point, { minLength: 3, maxLength: 6 });
const obstacleType = fc.constantFrom('house', 'shed', 'fence', 'water_tank', 'compost_bin', 'patio', 'path', 'seating');

// Designs with 1..3 beds and 0..6 placements, each placement referencing an existing bed.
// Only obstacle types are used, so loading never derives an enclosureId.
const designWithPlacements = fc
  .record({
    postcode: fc.stringMatching(/^[0-9]{4}$/),
    northAngle: fc.integer({ min: 0, max: 359 }),
    lot: polygon,
    structures: fc.array(fc.record({ type: obstacleType, polygon }), { maxLength: 3 }),
    beds: fc.array(fc.record({ polygon, surface: fc.constantFrom('mulch', 'gravel') }), {
      minLength: 1,
      maxLength: 3,
    }),
    placements: fc.array(
      fc.record({
        plantId: fc.stringMatching(/^[a-z_]{1,20}$/),
        bedPick: fc.nat(),
        position: point,
        spread: num(0.01, 150),
      }),
      { maxLength: 6 },
    ),
    hasPets: fc.boolean(),
  })
  .map((o) => {
    const beds = o.beds.map((b, i) => ({ id: `b${i}`, name: `B${i}`, polygon: b.polygon, surface: b.surface }));
    return {
      id: newDesignId(),
      name: 'Test',
      postcode: o.postcode,
      northAngle: o.northAngle,
      lotBoundary: o.lot,
      structures: o.structures.map((s, i) => ({ id: `s${i}`, name: `S${i}`, type: s.type, polygon: s.polygon })),
      beds,
      plantPlacements: o.placements.map((p, i) => ({
        id: `p${i}`,
        plantId: p.plantId,
        bedId: beds[p.bedPick % beds.length]!.id,
        position: p.position,
        spread: p.spread,
      })),
      hasPets: o.hasPets,
    };
  });

// Feature: plants-and-sun, Round trip (Requirement 17.12): A Design with Plant_Placements round-trips through JSON and DesignSchema
// **Validates: Requirements 10.1, 10.2, 10.5, 17.12, 19.1, 19.2, 19.6**
describe('Plant_Placement schema round trip', () => {
  it('survives JSON.stringify and DesignSchema.parse unchanged', () => {
    fc.assert(
      fc.property(designWithPlacements, (d) => {
        expect(DesignSchema.parse(JSON.parse(JSON.stringify(d)))).toEqual(d);
      }),
      { numRuns: 100 },
    );
  });

  it('loads a stored Design with Plant_Placements from the store without error', async () => {
    const dir = await mkdtemp(path.join(os.tmpdir(), 'hg-schema-'));
    try {
      const store = new DesignStore(dir);
      await store.init();
      await fc.assert(
        fc.asyncProperty(designWithPlacements, async (d) => {
          await writeFile(path.join(dir, `${d.id}.json`), JSON.stringify(d));
          const loaded = await store.load(d.id);
          expect(loaded.status).toBe('ok');
          if (loaded.status === 'ok') expect(loaded.design).toEqual(d);
        }),
        { numRuns: 100 },
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 30_000);
});
