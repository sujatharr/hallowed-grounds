import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import fc from 'fast-check';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { removeItem } from './operations.js';
import { DesignStore } from './store.js';
import type { Design, Point } from './types.js';

let dir: string;
let store: DesignStore;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-remove-'));
  store = new DesignStore(dir);
  await store.init();
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const coord = fc.integer({ min: 0, max: 100 });
const point = fc.tuple(coord, coord) as fc.Arbitrary<Point>;
const polygon = fc.array(point, { minLength: 3, maxLength: 6 });
const text = fc.string({ minLength: 1, maxLength: 20 });

// Designs with at least one bed and one placement; all IDs unique.
const designArb: fc.Arbitrary<Design> = fc
  .record({
    id: fc.uuid({ version: 4 }),
    name: text,
    postcode: fc.stringMatching(/^[0-9]{4}$/),
    northAngle: fc.integer({ min: 0, max: 359 }),
    lotBoundary: polygon,
    ids: fc.uniqueArray(fc.uuid({ version: 4 }), { minLength: 20, maxLength: 20 }),
    structures: fc.array(
      fc.record({ name: text, type: fc.constantFrom('house', 'shed', 'fence' as const), polygon }),
      { maxLength: 3 },
    ),
    beds: fc.array(
      fc.record({ name: text, polygon, surface: fc.constantFrom('lawn', 'mulch', 'gravel' as const) }),
      { minLength: 1, maxLength: 4 },
    ),
    placements: fc.array(
      fc.record({
        plantId: text,
        bedIndex: fc.nat(100),
        position: point,
        spread: fc.double({ min: 0.01, max: 150, noNaN: true }),
      }),
      { minLength: 1, maxLength: 6 },
    ),
  })
  .map((r) => {
    let n = 0;
    const structures = r.structures.map((s) => ({ id: r.ids[n++], ...s }));
    const beds = r.beds.map((b) => ({ id: r.ids[n++], ...b }));
    const plantPlacements = r.placements.map((p) => ({
      id: r.ids[n++],
      plantId: p.plantId,
      bedId: beds[p.bedIndex % beds.length].id,
      position: p.position,
      spread: p.spread,
    }));
    return {
      id: r.id,
      name: r.name,
      postcode: r.postcode,
      northAngle: r.northAngle,
      lotBoundary: r.lotBoundary,
      structures,
      beds,
      plantPlacements,
    };
  });

function checkRemoved(before: Design, after: Design, itemId: string, kind: 'bed' | 'placement') {
  expect(after.beds.some((b) => b.id === itemId)).toBe(false);
  expect(after.plantPlacements.some((p) => p.id === itemId)).toBe(false);
  expect(after.structures).toEqual(before.structures);
  expect(after.lotBoundary).toEqual(before.lotBoundary);
  if (kind === 'placement') {
    expect(after.beds).toEqual(before.beds);
    expect(after.plantPlacements).toEqual(before.plantPlacements.filter((p) => p.id !== itemId));
  } else {
    expect(after.beds).toEqual(before.beds.filter((b) => b.id !== itemId));
    // placements of other beds remain
    expect(after.plantPlacements).toEqual(before.plantPlacements.filter((p) => p.bedId !== itemId));
  }
}

describe('removeItem properties', () => {
  it('Feature: hallowed-grounds-mcp-server, Property 13: Removing a placement removes only that placement', async () => {
    // **Validates: Requirements 6.1, 6.2, 10.3**
    await fc.assert(
      fc.asyncProperty(
        designArb,
        fc.boolean(),
        fc.nat(100),
        async (design, removeBed, pick) => {
          const kind = removeBed ? 'bed' : 'placement';
          const itemId = removeBed
            ? design.beds[pick % design.beds.length].id
            : design.plantPlacements[pick % design.plantPlacements.length].id;

          const result = removeItem(design, itemId);
          expect(result.ok).toBe(true);
          if (!result.ok) return;
          checkRemoved(design, result.design, itemId, kind);

          const saved = await store.save(result.design);
          expect(saved.status).toBe('ok');
          const loaded = await store.load(design.id);
          expect(loaded.status).toBe('ok');
          if (loaded.status !== 'ok') return;
          checkRemoved(design, loaded.design, itemId, kind);
        },
      ),
      { numRuns: 100 },
    );
  });
});
