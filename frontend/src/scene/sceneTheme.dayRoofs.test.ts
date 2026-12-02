// Feature: final-touches (task 6). Day 3D roofs are a clearly different, darker tone than the walls.
// Reads theme.css as text. **Validates: Requirements 5.1, 5.2, 5.3, 5.4, 7.10**
import { describe, expect, it } from 'vitest';
import { contrastRatio, relativeLuminance } from './contrast';
import { DAY_OVERRIDES_BASELINE, NIGHT_BASELINE, NIGHT_CHANGED_KEYS } from './themeBaseline.testUtil';
import { dayOverrides, dayTokens, nightTokens } from './themeTokens.testUtil';

const night = nightTokens();
const day = dayTokens();
const MIN_ROOF_CONTRAST = 1.5;

/** The Night roof tokens as task 5 set them. Task 6 must not change them. */
const NIGHT_ROOFS_FROM_TASK_5: Record<string, string> = {
  'color-scene-roof-house': '#8f90ad',
  'color-scene-roof-garage': '#8c8ea8',
};

describe('Day roofs differ from walls', () => {
  for (const type of ['house', 'garage']) {
    const wall = () => day[`color-scene-structure-${type}`]!;
    const roof = () => day[`color-scene-roof-${type}`]!;

    it(`${type}: the roof has at least 1.5:1 against the wall`, () => {
      expect(roof(), `day roof ${type}`).toMatch(/^#[0-9a-f]{6}$/i);
      expect(contrastRatio(roof(), wall())).toBeGreaterThanOrEqual(MIN_ROOF_CONTRAST);
    });

    it(`${type}: the roof is darker than the wall`, () => {
      expect(relativeLuminance(roof())).toBeLessThan(relativeLuminance(wall()));
    });
  }
});

describe('nothing else changed', () => {
  it('keeps the value of every existing Day token (new Day tokens are allowed)', () => {
    const now = dayOverrides();
    for (const [key, value] of Object.entries(DAY_OVERRIDES_BASELINE)) expect(now[key], `day ${key}`).toBe(value);
  });

  it('keeps every Night token not changed by task 5, and the Night roofs from task 5', () => {
    for (const [key, value] of Object.entries(NIGHT_BASELINE)) {
      if (NIGHT_CHANGED_KEYS.includes(key)) continue;
      expect(night[key], `night ${key}`).toBe(value);
    }
    for (const [key, value] of Object.entries(NIGHT_ROOFS_FROM_TASK_5)) expect(night[key], `night ${key}`).toBe(value);
  });
});
