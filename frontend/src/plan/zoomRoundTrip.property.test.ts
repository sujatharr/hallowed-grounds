import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ZOOM_MAX, ZOOM_MIN, zoomAround, type Viewport } from './zoomMaths';
import { createPlanTransform, withViewport } from './transform';

const viewportArb = fc.record({
  zoom: fc.double({ min: ZOOM_MIN, max: ZOOM_MAX, noNaN: true }),
  panX: fc.double({ min: -2000, max: 2000, noNaN: true }),
  panY: fc.double({ min: -2000, max: 2000, noNaN: true }),
});
const pointArb = fc.record({
  x: fc.double({ min: -2000, max: 2000, noNaN: true }),
  y: fc.double({ min: -2000, max: 2000, noNaN: true }),
});
const factorArb = fc.double({ min: 0.1, max: 10, noNaN: true });

function close(a: number, b: number): boolean {
  return Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
}

describe('zoom round trip', () => {
  // Feature: haunted-ui, Property 14: zoom in then out round-trips when not clamped
  /** **Validates: Requirements 16.4** */
  it('zooming by f then 1/f around the same point restores the viewport when neither step clamps', () => {
    fc.assert(
      fc.property(viewportArb, pointArb, factorArb, (v, p, f) => {
        const target1 = v.zoom * f;
        const target2 = target1 * (1 / f);
        fc.pre(target1 >= ZOOM_MIN && target1 <= ZOOM_MAX);
        fc.pre(target2 >= ZOOM_MIN && target2 <= ZOOM_MAX);
        const once: Viewport = zoomAround(v, f, p);
        const back: Viewport = zoomAround(once, 1 / f, p);
        expect(close(back.zoom, v.zoom)).toBe(true);
        expect(close(back.panX, v.panX)).toBe(true);
        expect(close(back.panY, v.panY)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: haunted-ui, Property 14: zoom in then out round-trips when not clamped
  /** **Validates: Requirements 16.4** */
  it('withViewport.toPlan inverts toScreen after the round trip', () => {
    const base = createPlanTransform({ minX: 0, minY: 0, width: 20, height: 10 }, { width: 800, height: 600 }, 24);
    if (!base.ok) throw new Error('base transform failed');
    fc.assert(
      fc.property(
        viewportArb,
        pointArb,
        factorArb,
        fc.tuple(fc.double({ min: 0, max: 20, noNaN: true }), fc.double({ min: 0, max: 10, noNaN: true })),
        (v, p, f, plan) => {
          fc.pre(v.zoom * f >= ZOOM_MIN && v.zoom * f <= ZOOM_MAX);
          fc.pre(v.zoom * f * (1 / f) >= ZOOM_MIN && v.zoom * f * (1 / f) <= ZOOM_MAX);
          const back = zoomAround(zoomAround(v, f, p), 1 / f, p);
          const a = withViewport(base.value, v).toScreen(plan);
          const b = withViewport(base.value, back).toScreen(plan);
          expect(close(a[0], b[0])).toBe(true);
          expect(close(a[1], b[1])).toBe(true);
          const round = withViewport(base.value, back).toPlan(b);
          expect(close(round[0], plan[0])).toBe(true);
          expect(close(round[1], plan[1])).toBe(true);
        },
      ),
      { numRuns: 100 },
    );
  });
});
