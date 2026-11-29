// Validates: Requirements 2.8
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { bedsAndStructuresBox } from './fitBeds';
import { ZOOM_MAX, zoomToBox } from './zoomMaths';
import type { Design, Point } from '../api/types';

const toScreen = (p: Point): [number, number] => [p[0] * 10 + 5, 200 - p[1] * 10];

const polygon = fc
  .tuple(fc.integer({ min: 0, max: 40 }), fc.integer({ min: 0, max: 20 }), fc.integer({ min: 1, max: 20 }), fc.integer({ min: 1, max: 20 }))
  .map(([x, y, w, h]): Point[] => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ]);

describe('bedsAndStructuresBox with zoomToBox', () => {
  it('keeps every bed and structure polygon inside the margin unless ZOOM_MAX is hit', () => {
    fc.assert(
      fc.property(fc.array(polygon, { minLength: 1, maxLength: 4 }), fc.array(polygon, { maxLength: 3 }), (bedPolys, structPolys) => {
        const design = {
          beds: bedPolys.map((p, i) => ({ id: `b${i}`, name: 'B', surface: 'mulch', polygon: p })),
          structures: structPolys.map((p, i) => ({ id: `s${i}`, name: 'S', type: 'shed', polygon: p })),
        } as unknown as Design;
        const box = bedsAndStructuresBox(design, toScreen)!;
        const panel = { width: 800, height: 600 };
        const margin = 24;
        const v = zoomToBox(box, panel, margin, { zoom: 1, panX: 0, panY: 0 });
        if (v.zoom >= ZOOM_MAX) return;
        const eps = 1e-6;
        for (const poly of [...bedPolys, ...structPolys]) {
          for (const pt of poly) {
            const [sx, sy] = toScreen(pt);
            const x = sx * v.zoom + v.panX;
            const y = sy * v.zoom + v.panY;
            expect(x).toBeGreaterThanOrEqual(margin - eps);
            expect(x).toBeLessThanOrEqual(panel.width - margin + eps);
            expect(y).toBeGreaterThanOrEqual(margin - eps);
            expect(y).toBeLessThanOrEqual(panel.height - margin + eps);
          }
        }
      }),
    );
  });
});
