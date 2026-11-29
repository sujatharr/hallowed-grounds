import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { rulerTicks } from './rulerTicks';

const STEPS = [1, 2, 5, 10, 20, 50, 100];

describe('rulerTicks properties', () => {
  // Feature: plan-visuals, Property 10: rulerTicks produces valid, ordered, spaced ticks
  // **Validates: Requirements 15.3, 15.4, 15.5**
  it('Property 10: rulerTicks produces valid, ordered, spaced ticks', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.1, max: 1000, noNaN: true }),
        fc.double({ min: 0.01, max: 200, noNaN: true }),
        fc.double({ min: 0.5, max: 300, noNaN: true }),
        (extent, scale, minSpacing) => {
          const ticks = rulerTicks(extent, scale, minSpacing);
          expect(ticks.length).toBeGreaterThan(0);
          expect(ticks[0].value).toBe(0);

          const step = ticks.length > 1 ? ticks[1].value - ticks[0].value : STEPS[0];
          if (ticks.length > 1) expect(STEPS).toContain(step);
          const expectedStep = STEPS.find((s) => s * scale >= minSpacing) ?? 100;
          if (ticks.length > 1) expect(step).toBe(expectedStep);

          ticks.forEach((t, i) => {
            expect(Number.isFinite(t.position)).toBe(true);
            expect(t.value).toBeGreaterThanOrEqual(0);
            expect(t.value).toBeLessThanOrEqual(extent);
            expect(t.value % expectedStep).toBe(0);
            expect(t.position).toBeCloseTo(t.value * scale, 6);
            expect(t.major).toBe(t.value % 5 === 0);
            if (i > 0) {
              expect(t.value).toBeGreaterThan(ticks[i - 1].value);
              expect(t.position).toBeGreaterThan(ticks[i - 1].position);
              if (100 * scale >= minSpacing) {
                expect(t.position - ticks[i - 1].position).toBeGreaterThanOrEqual(minSpacing - 1e-9);
              }
            }
          });
          // Nothing is skipped: the next multiple would exceed the extent.
          const last = ticks[ticks.length - 1].value;
          expect(last + expectedStep).toBeGreaterThan(extent);
        },
      ),
      { numRuns: 20 },
    );
  });

  // Feature: plan-visuals, Property 11: rulerTicks returns nothing for invalid input
  // **Validates: Requirements 15.5, 12.12**
  it('Property 11: rulerTicks returns nothing for invalid input', () => {
    const invalid = fc.oneof(
      fc.double({ max: 0, noNaN: true }),
      fc.constantFrom(NaN, Infinity, -Infinity, 0, -0),
    );
    const valid = fc.double({ min: 0.1, max: 100, noNaN: true });
    fc.assert(
      fc.property(invalid, valid, fc.double({ min: 0, max: 200, noNaN: true }), fc.boolean(), (bad, good, minSpacing, badExtent) => {
        expect(rulerTicks(badExtent ? bad : good, badExtent ? good : bad, minSpacing)).toEqual([]);
        expect(rulerTicks(bad, bad, minSpacing)).toEqual([]);
      }),
      { numRuns: 20 },
    );
  });
});
