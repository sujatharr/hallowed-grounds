/**
 * Rung 2 of the designer-polish direction ladder. Literal expectations for My yard
 * (northAngle 90: page-left is south, page-top is west, page-right is north).
 *
 * Feature: designer-polish
 * **Validates: Requirements 1.3, 1.4, 1.5, 1.6**
 */
import { describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import { myYard } from './fixtures/myYard.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';

const result = checkDesign(myYard, loadCatalogue(), 2025);

function windowId(nameEnd: string): string {
  const w = (myYard.windows ?? []).find((x) => x.name.endsWith(nameEnd));
  if (!w) throw new Error(`no window ending ${nameEnd}`);
  return w.id;
}

describe('checkDesign direction fields for My yard (anchored literals)', () => {
  it('northAngle is 90', () => {
    expect(myYard.northAngle).toBe(90);
  });

  it('the south window looks to the page-left (270)', () => {
    expect(result.windowViews?.[windowId('south window')]).toBe(270);
  });

  it('the west window looks to the page-top (0)', () => {
    expect(result.windowViews?.[windowId('west window')]).toBe(0);
  });

  it('the winter sun comes from the page-right (90)', () => {
    const sun = result.sceneSun?.winter;
    expect(sun?.sunUp).toBe(true);
    // Brisbane in June: the sun is highest in the north, which is page-right here.
    expect(Math.abs(((sun!.pageAngleDeg - 90 + 540) % 360) - 180)).toBeLessThan(15);
  });
});
