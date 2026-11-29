import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { createPlanTransform, withViewport } from './transform';
import { fitViewport } from './zoomMaths';

// Feature: haunted-ui, Property 15: Fit keeps every lot vertex inside the panel, and is idempotent
// **Validates: Requirements 16.5, 16.6**
describe('Property 15: fitViewport', () => {
  const boxArb = fc.record({
    minX: fc.double({ min: -1000, max: 1000, noNaN: true }),
    minY: fc.double({ min: -1000, max: 1000, noNaN: true }),
    width: fc.double({ min: 0.1, max: 1000, noNaN: true }),
    height: fc.double({ min: 0.1, max: 1000, noNaN: true }),
  });
  const panelArb = fc.record({
    width: fc.integer({ min: 100, max: 2000 }),
    height: fc.integer({ min: 100, max: 2000 }),
  });
  const marginArb = fc.integer({ min: 0, max: 40 });

  it('keeps every box vertex inside the panel and is idempotent', () => {
    fc.assert(
      fc.property(boxArb, panelArb, marginArb, (box, panel, margin) => {
        const base = createPlanTransform(box, panel, margin);
        expect(base.ok).toBe(true);
        if (!base.ok) return;

        const vp = fitViewport(box, panel, margin);
        const t = withViewport(base.value, vp);
        const eps = 1e-6;
        const corners: [number, number][] = [
          [box.minX, box.minY],
          [box.minX + box.width, box.minY],
          [box.minX, box.minY + box.height],
          [box.minX + box.width, box.minY + box.height],
        ];
        for (const c of corners) {
          const [sx, sy] = t.toScreen(c);
          expect(sx).toBeGreaterThanOrEqual(-eps);
          expect(sx).toBeLessThanOrEqual(panel.width + eps);
          expect(sy).toBeGreaterThanOrEqual(-eps);
          expect(sy).toBeLessThanOrEqual(panel.height + eps);
        }

        expect(fitViewport(box, panel, margin)).toEqual(vp);
      }),
      { numRuns: 100 },
    );
  });
});
