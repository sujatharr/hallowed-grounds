import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { newDesignId } from './ids.js';
import { addBed } from './operations.js';
import { DesignStore } from './store.js';
import type { Design, Point, Surface } from './types.js';

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

const surface = fc.constantFrom<Surface>('lawn', 'mulch', 'gravel');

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
                surface: 'lawn' as Surface,
              })),
              plantPlacements: [],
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
