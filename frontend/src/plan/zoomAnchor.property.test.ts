import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createPlanTransform, withViewport } from './transform';
import { ZOOM_MAX, ZOOM_MIN, zoomAround } from './zoomMaths';

const num = (min: number, max: number) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

describe('zoom anchoring', () => {
  // Feature: haunted-ui, Property 12: zoom keeps the anchored plan point under the pointer
  // **Validates: Requirements 16.2**
  it('keeps the plan point under the pointer fixed when the zoom is not clamped', () => {
    fc.assert(
      fc.property(
        num(0, 100), // box minX
        num(0, 100), // box minY
        num(1, 200), // box width
        num(1, 200), // box height
        num(200, 1500), // panel width
        num(200, 1500), // panel height
        num(ZOOM_MIN, ZOOM_MAX), // starting zoom
        num(ZOOM_MIN, ZOOM_MAX), // target zoom (so the result is never clamped)
        num(-500, 500), // panX
        num(-500, 500), // panY
        num(0, 1500), // pointer x
        num(0, 1500), // pointer y
        (minX, minY, width, height, pw, ph, z0, z1, panX, panY, px, py) => {
          const outcome = createPlanTransform({ minX, minY, width, height }, { width: pw, height: ph }, 20);
          if (!outcome.ok) return;
          const viewport = { zoom: z0, panX, panY };
          const before = withViewport(outcome.value, viewport);
          const p = before.toPlan([px, py]);

          const next = zoomAround(viewport, z1 / z0, { x: px, y: py });
          const after = withViewport(outcome.value, next);
          const [sx, sy] = after.toScreen(p);

          const tol = 1e-6 * (1 + Math.abs(px) + Math.abs(py) + Math.abs(panX) + Math.abs(panY));
          expect(Math.abs(sx - px)).toBeLessThanOrEqual(tol);
          expect(Math.abs(sy - py)).toBeLessThanOrEqual(tol);
        },
      ),
      { numRuns: 100 },
    );
  });
});
