// Feature: designer-polish, Property 23: Framing. The hero and reset views fill about 80% of the canvas
// width, and the lot is never cut off. The fill is computed by projecting the lot corners.
// **Validates: Requirements 7.4, 7.5**
import { describe, expect, it } from 'vitest';
import { heroView, PRESET_VERTICAL_FOV_DEG, projectedSpans, resetView } from './cameraPresets';
import type { LotBoundingBox } from './sceneTypes';

const LOTS: LotBoundingBox[] = [
  { minX: 0, minY: 0, maxX: 10, maxY: 10 },
  { minX: 0, minY: 0, maxX: 20, maxY: 10 },
  { minX: 0, minY: 0, maxX: 20, maxY: 32 },
  { minX: 5, minY: -3, maxX: 45, maxY: 12 },
  { minX: 0, minY: 0, maxX: 8, maxY: 30 },
];
const ASPECTS = [16 / 9, 4 / 3, 1];
const ANGLES = [0, 45, 90, 180, 270, 315];

/** Vertical fill at which the lot would touch the canvas edge. */
const VERTICAL_LIMIT = 0.95;

describe('hero and reset framing', () => {
  for (const aspect of ASPECTS) {
    for (const box of LOTS) {
      for (const angle of ANGLES) {
        it(`hero: ${box.maxX - box.minX} x ${box.maxY - box.minY} lot, north ${angle}, aspect ${aspect.toFixed(2)}`, () => {
          const pose = heroView(box, angle, aspect);
          const { width, height } = projectedSpans(pose, box, PRESET_VERTICAL_FOV_DEG, aspect);
          // The lot is never cut off.
          expect(height).toBeLessThanOrEqual(VERTICAL_LIMIT + 1e-6);
          expect(width).toBeLessThanOrEqual(1 + 1e-6);
          // When the height is not the limit, the lot fills about 80% of the width (75% to 85%).
          if (height < VERTICAL_LIMIT - 1e-3) {
            expect(width).toBeGreaterThanOrEqual(0.75);
            expect(width).toBeLessThanOrEqual(0.85);
          }
        });
      }
    }
    for (const box of LOTS) {
      it(`reset: ${box.maxX - box.minX} x ${box.maxY - box.minY} lot, aspect ${aspect.toFixed(2)}`, () => {
        const pose = resetView(box, aspect);
        const { width, height } = projectedSpans(pose, box, PRESET_VERTICAL_FOV_DEG, aspect);
        expect(height).toBeLessThanOrEqual(VERTICAL_LIMIT + 1e-6);
        if (height < VERTICAL_LIMIT - 1e-3) {
          expect(width).toBeGreaterThanOrEqual(0.75);
          expect(width).toBeLessThanOrEqual(0.85);
        }
      });
    }
  }

  it('fills about 80% of the width for a typical lot (the My yard 20 x 32 lot from the north side)', () => {
    const box = LOTS[2]!;
    const { width } = projectedSpans(heroView(box, 90), box, PRESET_VERTICAL_FOV_DEG, 16 / 9);
    expect(width).toBeCloseTo(0.8, 2);
  });

  it('keeps the target at the lot centre and the elevation at 35 degrees', () => {
    const pose = heroView(LOTS[1]!, 30, 4 / 3);
    expect(pose.target).toEqual({ x: 0, y: 0, z: 0 });
    const horizontal = Math.hypot(pose.position.x, pose.position.z);
    expect((Math.atan2(pose.position.y, horizontal) * 180) / Math.PI).toBeCloseTo(35, 6);
  });

  it('is the same for the same inputs, and the default aspect is 16:9', () => {
    expect(heroView(LOTS[0]!, 10, 1.5)).toEqual(heroView(LOTS[0]!, 10, 1.5));
    expect(heroView(LOTS[0]!, 10)).toEqual(heroView(LOTS[0]!, 10, 16 / 9));
    expect(resetView(LOTS[0]!)).toEqual(resetView(LOTS[0]!, 16 / 9));
  });
});
