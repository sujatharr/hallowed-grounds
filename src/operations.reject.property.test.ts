import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { newDesignId } from './ids.js';
import { addBed } from './operations.js';
import type { Design, Point, Surface } from './types.js';

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

const surface = fc.constantFrom<Surface>('lawn', 'mulch', 'gravel');

const makeDesign = (w: number, h: number, structureName: string, withStructure: boolean): Design => ({
  id: newDesignId(),
  name: 'Yard',
  postcode: '0800',
  northAngle: 0,
  lotBoundary: rect(0, 0, w, h),
  structures: withStructure
    ? [{ id: newDesignId(), name: structureName, type: 'shed', polygon: rect(10, 0, 20, h) }]
    : [],
  beds: [{ id: newDesignId(), name: 'Existing', polygon: rect(0, 0, 1, 1), surface: 'lawn' }],
  plantPlacements: [],
});

describe('addBed geometry rejection property tests', () => {
  it(
    'Feature: hallowed-grounds-mcp-server, Property 9: Beds that violate geometry rules are rejected with a bounded warning',
    () => {
      // **Validates: Requirements 5.4, 5.5, 8.3, 10.4**
      fc.assert(
        fc.property(
          fc.record({
            w: fc.integer({ min: 25, max: 60 }),
            h: fc.integer({ min: 5, max: 40 }),
            withStructure: fc.boolean(),
            structureName: fc.string({ minLength: 1, maxLength: 100 }),
            bedName: fc.string({ minLength: 1, maxLength: 100 }),
            surface,
            // outside-lot case: bed sticks out past one side of the lot
            side: fc.constantFrom('left', 'right', 'bottom', 'top'),
            out: fc.integer({ min: 1, max: 15 }),
            size: fc.integer({ min: 1, max: 5 }),
            fullyOutside: fc.boolean(),
            // overlap case: bed inside lot overlapping structure [10,20]
            ox1: fc.integer({ min: 5, max: 18 }),
            oy1: fc.integer({ min: 0, max: 3 }),
            kind: fc.constantFrom('outside', 'overlap'),
          }),
          (s) => {
            const overlap = s.kind === 'overlap';
            const design = makeDesign(s.w, s.h, s.structureName, s.withStructure || overlap);
            const snapshot = structuredClone(design);

            let polygon: Point[];
            if (overlap) {
              // x range [ox1, ox1+size+1] always crosses into (10,20) interior
              const x1 = Math.min(s.ox1, 19);
              const x2 = Math.max(x1 + s.size + 1, 11);
              polygon = rect(x1, s.oy1, Math.min(x2, s.w), s.oy1 + 2);
              if (!(polygon[1]![0] > 10 && polygon[0]![0] < 20)) return;
            } else {
              const d = s.fullyOutside ? s.size + s.out : 0;
              switch (s.side) {
                case 'left':
                  polygon = rect(-s.out - d, 1, -s.out + s.size - d + (s.fullyOutside ? 0 : s.out + 1), 3);
                  break;
                case 'right':
                  polygon = rect(s.w - 1 + (s.fullyOutside ? s.out : 0), 1, s.w + s.out + s.size, 3);
                  break;
                case 'bottom':
                  polygon = rect(1, -s.out - s.size, 3, s.fullyOutside ? -s.out / 2 - 0.5 : 1);
                  break;
                default:
                  polygon = rect(1, s.fullyOutside ? s.h + s.out : s.h - 1, 3, s.h + s.out + s.size);
              }
            }

            const result = addBed(
              design,
              { name: s.bedName === 'Existing' ? 'Other' : s.bedName, polygon, surface: s.surface },
              newDesignId(),
            );

            expect(result.ok).toBe(false);
            if (result.ok) return;
            expect(result.kind).toBe(overlap ? 'structure_overlap' : 'outside_lot');
            expect(result.message.length).toBeLessThanOrEqual(200);
            if (overlap) {
              expect(result.message).toContain('overlaps structure');
            } else {
              expect(result.message).toContain('outside the lot boundary');
            }
            expect(design).toEqual(snapshot);
          },
        ),
        { numRuns: 200 },
      );
    },
  );
});
