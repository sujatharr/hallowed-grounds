import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isValidDesignId, newDesignId } from './ids.js';
import { addBed, createDesign } from './operations.js';
import type { Point } from './types.js';

const lot: Point[] = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
];

describe('generated ID uniqueness property tests', () => {
  it('Feature: hallowed-grounds-mcp-server, Property 3: Generated IDs are unique', () => {
    // **Validates: Requirements 1.5**
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 8 }),
        fc.integer({ min: 1, max: 30 }),
        (designCount, bedCount) => {
          const all: string[] = [];
          for (let d = 0; d < designCount; d++) {
            let design = createDesign(
              { name: `Design ${d}`, postcode: '0800', lotBoundary: lot },
              newDesignId(),
            );
            all.push(design.id);
            for (let b = 0; b < bedCount; b++) {
              const x = b % 10;
              const y = Math.floor(b / 10);
              const result = addBed(
                design,
                {
                  name: `Bed ${b}`,
                  polygon: [
                    [x * 5, y * 5],
                    [x * 5 + 4, y * 5],
                    [x * 5 + 4, y * 5 + 4],
                    [x * 5, y * 5 + 4],
                  ],
                  surface: 'mulch',
                },
                newDesignId(),
              );
              expect(result.ok).toBe(true);
              if (!result.ok) return;
              design = result.design;
              all.push(design.beds[design.beds.length - 1].id);
            }
          }
          expect(new Set(all).size).toBe(all.length);
          for (const id of all) expect(isValidDesignId(id)).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });
});
