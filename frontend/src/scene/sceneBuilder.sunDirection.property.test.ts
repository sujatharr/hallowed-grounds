import { describe, it } from 'vitest';
import fc from 'fast-check';
import type { CheckResult } from '../api/types';
import { buildScene } from './sceneBuilder';
import { colours, designAndCheck, richCheckFor } from './testArbitraries';

// Feature: plan-3d-view, Property 10: Sun direction round trip through Scene_Mapping
// **Validates: Requirements 11.1, 11.2, 11.7**
describe('buildScene sun direction', () => {
  it('round-trips the page angle and keeps the altitude sign', () => {
    fc.assert(
      fc.property(
        designAndCheck.chain(({ design }) =>
          fc.record({
            design: fc.constant(design),
            check: richCheckFor(design, []),
            alt: fc.double({ min: -89, max: 89, noNaN: true }),
            angle: fc.double({ min: 0, max: 359.999, noNaN: true }),
            season: fc.constantFrom('summer' as const, 'winter' as const),
          }),
        ),
        ({ design, check, alt, angle, season }) => {
          const base =
            check ?? ({ beds: [], warnings: [], unknownPlantIds: [], plants: {} } as unknown as CheckResult);
          const withSun = {
            ...base,
            sceneSun: {
              summer: { altitudeDeg: alt, pageAngleDeg: angle, sunUp: alt > 0 },
              winter: { altitudeDeg: alt, pageAngleDeg: angle, sunUp: alt > 0 },
            },
          } as unknown as CheckResult;
          const sun = buildScene(design, withSun, season, colours).sun;
          if (!sun.available) throw new Error('sun unavailable');
          if (!sun.direction) throw new Error('sun direction missing');
          const { x, y, z } = sun.direction;
          let back = (Math.atan2(x, -z) * 180) / Math.PI;
          if (back < 0) back += 360;
          if (back >= 360) back -= 360;
          const diff = Math.abs(back - angle);
          const wrapped = Math.min(diff, 360 - diff);
          if (wrapped > 0.001) throw new Error(`angle ${angle} came back as ${back}`);
          // Skip near-zero altitudes, where the conversion to radians can underflow to 0.
          if (alt > 0.001 && !(y > 0)) throw new Error('y should be positive');
          if (alt < -0.001 && !(y < 0)) throw new Error('y should be negative');
        },
      ),
      { numRuns: 20 },
    );
  });
});
