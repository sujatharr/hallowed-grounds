import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { createPlanTransform } from './transform';

describe('Plan_Transform properties', () => {
  // Feature: hallowed-grounds-web-app, Property 1: Plan point round-trip through the transform
  // **Validates: Requirements 5.8, 12.3**
  it('Property 1: toPlan(toScreen(p)) returns p within 1e-9 metres', () => {
    const arbBox = fc.record({
      minX: fc.double({ min: -1000, max: 1000, noNaN: true }),
      minY: fc.double({ min: -1000, max: 1000, noNaN: true }),
      width: fc.double({ min: 0.5, max: 500, noNaN: true }),
      height: fc.double({ min: 0.5, max: 500, noNaN: true }),
    });
    const arbPanel = fc.record({
      width: fc.integer({ min: 100, max: 3000 }),
      height: fc.integer({ min: 100, max: 3000 }),
    });
    const arbMargin = fc.integer({ min: 0, max: 40 });
    // Fractions place each point at or beyond the lot (-0.5..1.5 of its extent).
    const arbFrac = fc.double({ min: -0.5, max: 1.5, noNaN: true });

    fc.assert(
      fc.property(arbBox, arbPanel, arbMargin, arbFrac, arbFrac, (box, panel, margin, fx, fy) => {
        const outcome = createPlanTransform(box, panel, margin);
        expect(outcome.ok).toBe(true);
        if (!outcome.ok) return;
        const p: [number, number] = [box.minX + fx * box.width, box.minY + fy * box.height];
        const back = outcome.value.toPlan(outcome.value.toScreen(p));
        expect(Math.abs(back[0] - p[0])).toBeLessThanOrEqual(1e-9);
        expect(Math.abs(back[1] - p[1])).toBeLessThanOrEqual(1e-9);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: hallowed-grounds-web-app, Property 2: Points inside the lot stay inside the panel margin
  // **Validates: Requirements 5.7**
  it('Property 2: points inside the lot are at least the margin from every panel edge', () => {
    const arbBox = fc.record({
      minX: fc.double({ min: -1000, max: 1000, noNaN: true }),
      minY: fc.double({ min: -1000, max: 1000, noNaN: true }),
      width: fc.double({ min: 0.5, max: 500, noNaN: true }),
      height: fc.double({ min: 0.5, max: 500, noNaN: true }),
    });
    const arbPanel = fc.record({
      width: fc.integer({ min: 100, max: 3000 }),
      height: fc.integer({ min: 100, max: 3000 }),
    });
    const arbMargin = fc.integer({ min: 0, max: 40 });
    const arbFrac = fc.double({ min: 0, max: 1, noNaN: true });
    const eps = 1e-6;

    fc.assert(
      fc.property(arbBox, arbPanel, arbMargin, arbFrac, arbFrac, (box, panel, margin, fx, fy) => {
        const outcome = createPlanTransform(box, panel, margin);
        expect(outcome.ok).toBe(true);
        if (!outcome.ok) return;
        const p: [number, number] = [box.minX + fx * box.width, box.minY + fy * box.height];
        const [sx, sy] = outcome.value.toScreen(p);
        expect(sx).toBeGreaterThanOrEqual(margin - eps);
        expect(sy).toBeGreaterThanOrEqual(margin - eps);
        expect(panel.width - sx).toBeGreaterThanOrEqual(margin - eps);
        expect(panel.height - sy).toBeGreaterThanOrEqual(margin - eps);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: hallowed-grounds-web-app, Property 3: Larger plan y always maps to smaller or equal screen y, larger plan x to larger or equal screen x
  // **Validates: Requirements 5.5, 5.6**
  it('Property 3: larger plan y maps to smaller or equal screen y, larger plan x to larger or equal screen x', () => {
    const arbBox = fc.record({
      minX: fc.double({ min: -1000, max: 1000, noNaN: true }),
      minY: fc.double({ min: -1000, max: 1000, noNaN: true }),
      width: fc.double({ min: 0.5, max: 500, noNaN: true }),
      height: fc.double({ min: 0.5, max: 500, noNaN: true }),
    });
    const arbPanel = fc.record({
      width: fc.integer({ min: 100, max: 3000 }),
      height: fc.integer({ min: 100, max: 3000 }),
    });
    const arbMargin = fc.integer({ min: 0, max: 40 });
    const arbCoord = fc.double({ min: -2000, max: 2000, noNaN: true });

    fc.assert(
      fc.property(
        arbBox,
        arbPanel,
        arbMargin,
        arbCoord,
        arbCoord,
        arbCoord,
        arbCoord,
        (box, panel, margin, x1, x2, y1, y2) => {
          const outcome = createPlanTransform(box, panel, margin);
          expect(outcome.ok).toBe(true);
          if (!outcome.ok) return;
          const t = outcome.value;
          const [lowY, highY] = y1 <= y2 ? [y1, y2] : [y2, y1];
          const [lowX, highX] = x1 <= x2 ? [x1, x2] : [x2, x1];
          // Same x, differing y: larger plan y gives smaller or equal screen y.
          expect(t.toScreen([x1, highY])[1]).toBeLessThanOrEqual(t.toScreen([x1, lowY])[1]);
          // Same y, differing x: larger plan x gives larger or equal screen x.
          expect(t.toScreen([highX, y1])[0]).toBeGreaterThanOrEqual(t.toScreen([lowX, y1])[0]);
        },
      ),
      { numRuns: 100 },
    );
  });

  // Feature: hallowed-grounds-web-app, Property 4: Invalid geometry always produces an error result, never a thrown exception or NaN
  // **Validates: Requirements 5.9**
  describe('Property 4: invalid geometry returns an error result', () => {
    const goodBox = { minX: 0, minY: 0, width: 20, height: 10 };
    const goodPanel = { width: 800, height: 600 };
    const arbBadSize = fc.oneof(
      fc.constantFrom(0, -0, NaN, Infinity, -Infinity),
      fc.double({ min: -1000, max: 0, noNaN: true }),
    );
    const arbGoodSize = fc.double({ min: 0.5, max: 500, noNaN: true });

    function expectError(run: () => ReturnType<typeof createPlanTransform>) {
      let outcome: ReturnType<typeof createPlanTransform> | undefined;
      expect(() => {
        outcome = run();
      }).not.toThrow();
      expect(outcome).toBeDefined();
      expect(outcome!.ok).toBe(false);
      if (!outcome!.ok) {
        expect(typeof outcome!.error).toBe('string');
        expect(outcome!.error.length).toBeGreaterThan(0);
      }
    }

    it('returns { ok: false, error } for a non-finite or non-positive lot width or height', () => {
      fc.assert(
        fc.property(arbBadSize, arbGoodSize, fc.boolean(), fc.boolean(), (bad, good, badWidth, both) => {
          const width = badWidth || both ? bad : good;
          const height = !badWidth || both ? bad : good;
          expectError(() => createPlanTransform({ ...goodBox, width, height }, goodPanel, 10));
        }),
        { numRuns: 100 },
      );
    });

    it('returns { ok: false, error } when the panel has no positive size after the margin', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: 0, max: 400 }),
          fc.integer({ min: 0, max: 400 }),
          fc.integer({ min: 0, max: 400 }),
          fc.boolean(),
          (w, h, extra, squeezeWidth) => {
            // Margin is at least half of the chosen dimension, so it leaves nothing.
            const panel = { width: w, height: h };
            const margin = Math.max(squeezeWidth ? w : h, 0) / 2 + extra;
            expectError(() => createPlanTransform(goodBox, panel, margin));
          },
        ),
        { numRuns: 100 },
      );
    });
  });
});
