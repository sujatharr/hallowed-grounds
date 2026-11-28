import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { newDesignId } from './ids.js';
import { addBed } from './operations.js';
import { DesignStore } from './store.js';
import { ENCLOSURE_TYPES, OBSTACLE_TYPES } from './types.js';
import type { Design, Point, Surface } from './types.js';

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

const surface = fc.constantFrom<Surface>('mulch', 'gravel');

// Lot is [0,W]x[0,H]. A structure occupies x in [20,W] (when present), so
// beds in x in [0,20] never share interior area with it (touching is allowed).
const scenario = fc.record({
  w: fc.integer({ min: 25, max: 60 }),
  h: fc.integer({ min: 5, max: 40 }),
  withStructure: fc.boolean(),
  designName: fc.string({ minLength: 1, maxLength: 30 }),
  existing: fc.uniqueArray(fc.string({ minLength: 1, maxLength: 20 }), { maxLength: 3 }),
  newName: fc.string({ minLength: 1, maxLength: 100 }),
  x1: fc.integer({ min: 0, max: 19 }),
  dx: fc.integer({ min: 1, max: 20 }),
  y1: fc.integer({ min: 0, max: 4 }),
  dy: fc.integer({ min: 1, max: 40 }),
  surface,
  newBedId: fc.uuid({ version: 4 }),
});

// Lot [0,60]x[0,60]. Obstacle at x in [40,50]; enclosure at [10,30]x[10,30]; an existing
// bed at [0,8]x[40,50]. A new bed is either fully inside the enclosure or in x in [30,40].
const enclosureScenario = fc.record({
  where: fc.constantFrom('inside', 'outside'),
  obstacleType: fc.constantFrom(...OBSTACLE_TYPES),
  enclosureType: fc.constantFrom(...ENCLOSURE_TYPES),
  fx1: fc.double({ min: 0, max: 1, noNaN: true }),
  fx2: fc.double({ min: 0, max: 1, noNaN: true }),
  fy1: fc.double({ min: 0, max: 1, noNaN: true }),
  fy2: fc.double({ min: 0, max: 1, noNaN: true }),
});

describe('addBed enclosure-aware property tests', () => {
  it('Feature: yard-structures-and-enclosures, Property 16: A Bed placement respecting all rules always succeeds', () => {
    // **Validates: Requirements 4.1**
    fc.assert(
      fc.property(enclosureScenario, (s) => {
        const [bx, by, bw, bh] = s.where === 'inside' ? [10, 10, 20, 20] : [30, 0, 10, 60];
        const x1 = bx + s.fx1 * (bw - 1);
        const x2 = x1 + 0.5 + s.fx2 * (bx + bw - x1 - 0.5);
        const y1 = by + s.fy1 * (bh - 1);
        const y2 = y1 + 0.5 + s.fy2 * (by + bh - y1 - 0.5);
        const design: Design = {
          id: newDesignId(),
          name: 'Yard',
          postcode: '4000',
          northAngle: 0,
          lotBoundary: rect(0, 0, 60, 60),
          structures: [
            { id: 'a1111111-1111-4111-8111-111111111111', name: 'Obs', type: s.obstacleType, polygon: rect(40, 0, 50, 60) },
            { id: 'b2222222-2222-4222-8222-222222222222', name: 'Encl', type: s.enclosureType, polygon: rect(10, 10, 30, 30) },
          ],
          beds: [{ id: 'c3333333-3333-4333-8333-333333333333', name: 'Old', polygon: rect(0, 40, 8, 50), surface: 'mulch' }],
          plantPlacements: [],
        };
        const newId = 'd4444444-4444-4444-8444-444444444444';
        const r = addBed(design, { name: 'New', polygon: rect(x1, y1, x2, y2), surface: 'mulch' }, newId);
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        const bed = r.design.beds.find((b) => b.id === newId);
        expect(bed?.enclosureId).toBe(s.where === 'inside' ? 'b2222222-2222-4222-8222-222222222222' : undefined);
      }),
      { numRuns: 100 },
    );
  });
});

describe('addBed property tests', () => {
  it(
    'Feature: hallowed-grounds-mcp-server, Property 8: Beds inside the lot are added and persisted',
    async () => {
      // **Validates: Requirements 5.1, 5.7, 2.3, 10.2**
      const dir = await mkdtemp(path.join(os.tmpdir(), 'hg-add-prop-'));
      const store = new DesignStore(dir);
      await store.init();
      try {
        await fc.assert(
          fc.asyncProperty(scenario, async (s) => {
            const x2 = Math.min(s.x1 + s.dx, 20);
            fc.pre(x2 > s.x1);
            const y2 = Math.min(s.y1 + s.dy, s.h);
            fc.pre(y2 > s.y1);
            fc.pre(!s.existing.includes(s.newName));

            const design: Design = {
              id: newDesignId(),
              name: s.designName,
              postcode: '0800',
              northAngle: 0,
              lotBoundary: rect(0, 0, s.w, s.h),
              structures: s.withStructure
                ? [
                    {
                      id: newDesignId(),
                      name: 'Shed',
                      type: 'shed',
                      polygon: rect(20, 0, s.w, s.h),
                    },
                  ]
                : [],
              beds: s.existing.map((name, i) => ({
                id: newDesignId(),
                name,
                // Clear of the new-bed region (x <= 20) so the bed-overlap rule does not apply.
                polygon: rect(21 + i, 0, 22 + i, 1),
                surface: 'mulch' as Surface,
              })),
              plantPlacements: [],
              hasPets: false,
            };
            const polygon = rect(s.x1, s.y1, x2, y2);

            const result = addBed(
              design,
              { name: s.newName, polygon, surface: s.surface },
              s.newBedId,
            );
            expect(result.ok).toBe(true);
            if (!result.ok) return;

            const saved = await store.save(result.design);
            expect(saved.status).toBe('ok');
            const loaded = await store.load(design.id);
            expect(loaded.status).toBe('ok');
            if (loaded.status !== 'ok') return;

            const bed = loaded.design.beds.find((b) => b.id === s.newBedId);
            expect(bed).toEqual({
              id: s.newBedId,
              name: s.newName,
              polygon,
              surface: s.surface,
            });
            expect(loaded.design).toEqual(result.design);
            expect(loaded.design.beds).toHaveLength(design.beds.length + 1);
          }),
          { numRuns: 100 },
        );
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    },
    120_000,
  );
});
