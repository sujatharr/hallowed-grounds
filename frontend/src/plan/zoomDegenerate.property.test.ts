import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { fitViewport, DEFAULT_VIEWPORT } from './zoomMaths';

// Feature: haunted-ui, Property 16: degenerate lot boundary yields the default viewport
describe('fitViewport with a degenerate lot', () => {
  it('returns DEFAULT_VIEWPORT when the box has zero width or zero height', () => {
    // **Validates: Requirements 16.7**
    const coord = fc.double({ min: -1000, max: 1000, noNaN: true });
    const size = fc.double({ min: 0.1, max: 1000, noNaN: true });
    const degenerateBox = fc.oneof(
      fc.record({ minX: coord, minY: coord, width: fc.constant(0), height: size }),
      fc.record({ minX: coord, minY: coord, width: size, height: fc.constant(0) }),
      fc.record({ minX: coord, minY: coord, width: fc.constant(0), height: fc.constant(0) }),
    );
    const panel = fc.record({
      width: fc.double({ min: 1, max: 4000, noNaN: true }),
      height: fc.double({ min: 1, max: 4000, noNaN: true }),
    });
    fc.assert(
      fc.property(degenerateBox, panel, fc.double({ min: 0, max: 100, noNaN: true }), (box, p, margin) => {
        expect(fitViewport(box, p, margin)).toEqual(DEFAULT_VIEWPORT);
      }),
      { numRuns: 100 },
    );
  });
});
