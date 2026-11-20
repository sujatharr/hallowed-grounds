import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addBed } from './operations.js';
import type { Design, Point, Surface } from './types.js';

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

const surface = fc.constantFrom<Surface>('lawn', 'mulch', 'gravel');

const scenario = fc.record({
  w: fc.integer({ min: 5, max: 60 }),
  h: fc.integer({ min: 5, max: 40 }),
  names: fc.uniqueArray(fc.string({ minLength: 1, maxLength: 100 }), {
    minLength: 1,
    maxLength: 5,
  }),
  pick: fc.nat(),
  surfaces: fc.array(surface, { minLength: 5, maxLength: 5 }),
  newSurface: surface,
  // New polygon may be inside, outside, or overlapping: the duplicate check comes first.
  px: fc.integer({ min: -50, max: 100 }),
  py: fc.integer({ min: -50, max: 100 }),
  pw: fc.integer({ min: 1, max: 50 }),
  ph: fc.integer({ min: 1, max: 50 }),
  newBedId: fc.uuid({ version: 4 }),
});

describe('addBed duplicate name property tests', () => {
  it('Feature: hallowed-grounds-mcp-server, Property 10: Duplicate bed names are rejected', () => {
    // **Validates: Requirements 5.9**
    fc.assert(
      fc.property(scenario, (s) => {
        const design: Design = {
          id: '11111111-1111-4111-8111-111111111111',
          name: 'Garden',
          postcode: '0800',
          northAngle: 0,
          lotBoundary: rect(0, 0, s.w, s.h),
          structures: [],
          beds: s.names.map((name, i) => ({
            id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
            name,
            polygon: rect(0, 0, 1, 1),
            surface: s.surfaces[i] as Surface,
          })),
          plantPlacements: [],
        };
        const before = structuredClone(design);
        const dupName = s.names[s.pick % s.names.length] as string;

        const result = addBed(
          design,
          {
            name: dupName,
            polygon: rect(s.px, s.py, s.px + s.pw, s.py + s.ph),
            surface: s.newSurface,
          },
          s.newBedId,
        );

        expect(result.ok).toBe(false);
        if (result.ok) return;
        expect(result.kind).toBe('duplicate_name');
        expect(design).toEqual(before);
      }),
      { numRuns: 100 },
    );
  });
});
