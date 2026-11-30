/**
 * Rung 6 of the designer-polish direction ladder: the server's winter shadows for My yard.
 * northAngle 90 puts north on the page-right, so the winter sun is on the right and shadows
 * fall to the page-left (smaller x).
 *
 * Feature: designer-polish
 * **Validates: Requirements 1.4, 1.5, 1.6**
 */
import { describe, expect, it } from 'vitest';
import { myYard } from '../fixtures/myYard.js';
import { winterShadowsFor } from './winterShadows.js';

describe('winterShadowsFor(My yard) (anchored literals)', () => {
  const shadows = winterShadowsFor(myYard, 2025);
  const house = myYard.structures.find((s) => s.name === 'House')!;
  const shadow = shadows.find((s) => s.structureId === house.id);

  it('has a shadow for the House', () => {
    expect(shadow).toBeDefined();
  });

  it('the House shadow lies on the page-left of the house (smaller x)', () => {
    const houseMinX = Math.min(...house.polygon.map((p) => p[0]));
    const shadowMinX = Math.min(...shadow!.polygon.map((p) => p[0]));
    expect(shadowMinX).toBeLessThan(houseMinX - 1);
  });

  it('the House shadow does not extend to the page-right of the house', () => {
    const houseMaxX = Math.max(...house.polygon.map((p) => p[0]));
    const shadowMaxX = Math.max(...shadow!.polygon.map((p) => p[0]));
    expect(shadowMaxX).toBeLessThanOrEqual(houseMaxX + 1e-6);
  });
});
