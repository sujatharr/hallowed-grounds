import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { northLabelPlacement } from './northLabel';

describe('northLabelPlacement properties', () => {
  // Feature: haunted-ui, Property 7: north label is always upright and at a constant distance
  // **Validates: Requirements 10.2, 10.3, 10.5**
  it('Property 7: north label is always upright and at a constant distance', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 359 }),
        fc.integer({ min: 1, max: 200 }),
        fc.integer({ min: 0, max: 50 }),
        (northAngle, armLengthPx, labelOffsetPx) => {
          const p = northLabelPlacement(northAngle, armLengthPx, labelOffsetPx);
          const reference = northLabelPlacement(0, armLengthPx, labelOffsetPx);
          expect(p.rotation).toBe(0);
          expect(Math.hypot(p.x, p.y)).toBeCloseTo(Math.hypot(reference.x, reference.y), 6);
        },
      ),
      { numRuns: 100 },
    );
  });
});
