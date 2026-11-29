// Bug condition exploration (plan-visuals-polish task 1). Fails on unfixed code: fitBeds.ts does not exist.
// Validates: Requirements 1.8, 2.8
import { describe, expect, it } from 'vitest';
import { bedsAndStructuresBox } from './fitBeds';
import type { Design, Point } from '../api/types';

const toScreen = (p: Point): [number, number] => [p[0] * 10, 100 - p[1] * 10];

function design(over: Partial<Design>): Design {
  return {
    id: 'd',
    name: 'D',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ],
    structures: [],
    beds: [],
    plantPlacements: [],
    ...over,
  };
}

describe('bedsAndStructuresBox', () => {
  it('returns the union screen box of beds and structures', () => {
    const d = design({
      beds: [
        {
          id: 'b',
          name: 'B',
          surface: 'mulch',
          polygon: [
            [1, 1],
            [3, 1],
            [3, 3],
            [1, 3],
          ],
        },
      ],
      structures: [
        {
          id: 's',
          name: 'S',
          type: 'shed',
          polygon: [
            [5, 2],
            [6, 2],
            [6, 4],
            [5, 4],
          ],
        },
      ],
    });
    expect(bedsAndStructuresBox(d, toScreen)).toEqual({ x: 10, y: 60, width: 50, height: 30 });
  });

  it('returns null when there are no beds and no structures', () => {
    expect(bedsAndStructuresBox(design({}), toScreen)).toBeNull();
  });
});
