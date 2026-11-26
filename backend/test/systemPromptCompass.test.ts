import { describe, it, expect } from 'vitest';
import { buildSystemPrompt } from '../src/claude/systemPrompt.js';

// Non-square lot away from the origin: x 10..40, y 5..25.
const lot = [
  [10, 5],
  [40, 5],
  [40, 25],
  [10, 25],
];

function promptFor(northAngle: number, extra: Record<string, unknown> = { lotBoundary: lot }): string {
  return buildSystemPrompt({ id: 'd1', name: 'Plot', northAngle, ...extra });
}

describe('compass-to-page table', () => {
  const cases: Array<{
    angle: number;
    sides: [string, string, string, string];
    corners: [string, string, string, string];
  }> = [
    { angle: 0, sides: ['top', 'right', 'bottom', 'left'], corners: ['(40, 25)', '(10, 25)', '(40, 5)', '(10, 5)'] },
    { angle: 90, sides: ['right', 'bottom', 'left', 'top'], corners: ['(40, 5)', '(40, 25)', '(10, 5)', '(10, 25)'] },
    { angle: 180, sides: ['bottom', 'left', 'top', 'right'], corners: ['(10, 5)', '(40, 5)', '(10, 25)', '(40, 25)'] },
    { angle: 270, sides: ['left', 'top', 'right', 'bottom'], corners: ['(10, 25)', '(10, 5)', '(40, 25)', '(40, 5)'] },
  ];

  for (const { angle, sides, corners } of cases) {
    it(`northAngle ${angle}: sides and corners`, () => {
      const p = promptFor(angle);
      expect(p).toContain(`- north = ${sides[0]} of the page`);
      expect(p).toContain(`- east = ${sides[1]} of the page`);
      expect(p).toContain(`- south = ${sides[2]} of the page`);
      expect(p).toContain(`- west = ${sides[3]} of the page`);
      expect(p).toContain(`- NE = ${corners[0]}`);
      expect(p).toContain(`- NW = ${corners[1]}`);
      expect(p).toContain(`- SE = ${corners[2]}`);
      expect(p).toContain(`- SW = ${corners[3]}`);
      expect(p).not.toContain('APPROXIMATE');
    });
  }

  it('northAngle 90 prints side values with units', () => {
    const p = promptFor(90);
    expect(p).toContain('- north = right of the page, x = 40 m (max x)');
    expect(p).toContain('- east = bottom of the page, y = 5 m (min y)');
    expect(p).toContain('- south = left of the page, x = 10 m (min x)');
    expect(p).toContain('- west = top of the page, y = 25 m (max y)');
  });

  it('non-multiple of 90 states the angle and an approximate nearest table', () => {
    const p = promptFor(100);
    expect(p).toContain('northAngle is 100 degrees');
    expect(p).toContain('APPROXIMATE');
    expect(p).toContain('nearest 90-degree orientation (90 degrees)');
    expect(p).toContain('- north = right of the page');
    expect(p).toContain('- NE = (40, 5)');
  });

  it('wraps angles of 360 and above', () => {
    expect(promptFor(360)).toContain('- north = top of the page');
    expect(promptFor(-90)).toContain('- north = left of the page');
  });

  it('missing, empty or malformed lotBoundary does not throw and omits coordinates', () => {
    for (const extra of [{}, { lotBoundary: [] }, { lotBoundary: 'x' }, { lotBoundary: [[1, 'a']] }, { lotBoundary: [null] }]) {
      let p = '';
      expect(() => {
        p = promptFor(90, extra);
      }).not.toThrow();
      expect(p).toContain('The lot bounds are unavailable');
      expect(p).toContain('- north = right of the page');
      expect(p).not.toContain('- NE =');
    }
  });

  it('non-finite northAngle does not throw', () => {
    expect(() => promptFor(Number.NaN)).not.toThrow();
    expect(promptFor(Number.NaN)).toContain('unavailable because northAngle is not a valid number');
  });

  it('instructs the groundskeeper to use the table and admit corrections', () => {
    const p = promptFor(0);
    expect(p).toContain('use the Compass-to-page table above');
    expect(p).toContain('Do not work out directions yourself');
    expect(p).toContain('say so plainly, correct it');
  });
});
