// Feature: designer-polish. **Validates: Requirement 8.7**
import { describe, expect, it } from 'vitest';
import { areaDisplayName } from './areaDisplayName';
import { fitAreaLabel } from './areaLabelFit';

const CHAR = 7;

describe('fitAreaLabel', () => {
  it('keeps a label that fits where it is, on one line', () => {
    const r = fitAreaLabel('Front yard', 20, 0, 400, CHAR);
    expect(r).toEqual({ x: 20, lines: ['Front yard'] });
  });

  it('shifts a label left when it would run past the right edge', () => {
    const r = fitAreaLabel('Backyard (west)', 300, 0, 360, CHAR);
    const width = 'Backyard (west)'.length * CHAR;
    expect(r.lines).toEqual(['Backyard (west)']);
    expect(r.x + width).toBeLessThanOrEqual(360);
    expect(r.x).toBeGreaterThanOrEqual(0);
  });

  it('never moves a label left of the left edge', () => {
    const r = fitAreaLabel('Side (south)', 5, 0, 40, CHAR);
    expect(r.x).toBeGreaterThanOrEqual(0);
  });

  it('wraps a label at spaces when the room is narrower than the text', () => {
    const r = fitAreaLabel('Backyard (west)', 0, 0, 80, CHAR);
    expect(r.lines.length).toBeGreaterThan(1);
    expect(r.lines.join(' ')).toBe('Backyard (west)');
    for (const line of r.lines.filter((l) => !/^\S+$/.test(l))) expect(line.length * CHAR).toBeLessThanOrEqual(80);
  });

  it('keeps every character of the label, so nothing is cut off', () => {
    for (const stored of ['front_yard', 'side_south', 'backyard_west', 'a_very_long_area_name_east']) {
      for (const room of [30, 60, 90, 200, 600]) {
        const name = areaDisplayName(stored);
        const r = fitAreaLabel(name, 10, 0, room, CHAR);
        expect(r.lines.join(' ')).toBe(name);
        expect(r.lines.every((l) => l.length > 0)).toBe(true);
      }
    }
  });

  it('keeps a single long word on its own line instead of cutting it', () => {
    const r = fitAreaLabel('Supercalifragilistic area', 0, 0, 50, CHAR);
    expect(r.lines[0]).toBe('Supercalifragilistic');
    expect(r.lines.join(' ')).toBe('Supercalifragilistic area');
  });

  it('returns no lines for an empty label', () => {
    expect(fitAreaLabel('', 10, 0, 100, CHAR).lines).toEqual([]);
  });
});
