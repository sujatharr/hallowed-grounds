import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { zoomAround, ZOOM_MIN, ZOOM_MAX } from './zoomMaths';

describe('zoomAround range properties', () => {
  // Feature: haunted-ui, Property 13: zoom factor is always within range
  // **Validates: Requirements 16.3**
  it('Property 13: zoom factor is always within range', () => {
    const viewport = fc.record({
      zoom: fc.double({ min: ZOOM_MIN, max: ZOOM_MAX, noNaN: true }),
      panX: fc.double({ min: -5000, max: 5000, noNaN: true }),
      panY: fc.double({ min: -5000, max: 5000, noNaN: true }),
    });
    const factor = fc.oneof(
      fc.double({ min: 1e-6, max: 1e6, noNaN: true }),
      fc.constantFrom(0.5, 1, 2, 1.25, 0.8, 1e-9, 1e9),
    );
    const point = fc.record({
      x: fc.double({ min: -2000, max: 2000, noNaN: true }),
      y: fc.double({ min: -2000, max: 2000, noNaN: true }),
    });
    fc.assert(
      fc.property(viewport, factor, point, (vp, f, p) => {
        const result = zoomAround(vp, f, p);
        expect(result.zoom).toBeGreaterThanOrEqual(ZOOM_MIN);
        expect(result.zoom).toBeLessThanOrEqual(ZOOM_MAX);
      }),
      { numRuns: 100 },
    );
  });
});
