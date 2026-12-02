// Feature: final-touches (task 5). Night 3D buildings stand out from the background; Day tokens are untouched.
// Reads theme.css as text. **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 7.9**
import { describe, expect, it } from 'vitest';
import { contrastRatio } from './contrast';
import { ambientLitColour } from './litColour.testUtil';
import { DAY_OVERRIDES_BASELINE, NIGHT_BASELINE, NIGHT_CHANGED_KEYS } from './themeBaseline.testUtil';
import { dayOverrides, dayTokens, nightTokens } from './themeTokens.testUtil';

const night = nightTokens();
const day = dayTokens();
const MIN_CONTRAST = 3;

function litColour(token: string): string {
  const albedo = night[token];
  expect(albedo, `night ${token}`).toMatch(/^#[0-9a-f]{6}$/i);
  const ambientColour = night['color-scene-ambient']!;
  return ambientLitColour(
    albedo!,
    { colour: ambientColour, intensity: Number.parseFloat(night['color-scene-ambient-intensity']!) },
    // The hemisphere light's sky takes the ambient colour (see buildLights in ThreeRenderer.tsx).
    { skyColour: ambientColour, intensity: Number.parseFloat(night['color-scene-hemisphere-intensity']!) },
  );
}

describe('Night buildings stand out from the background', () => {
  const background = night['color-scene-background']!;

  for (const type of ['house', 'garage']) {
    it(`${type}: the wall token has at least 3:1 against the background`, () => {
      expect(contrastRatio(night[`color-scene-structure-${type}`]!, background)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    });

    it(`${type}: the lit wall colour has at least 3:1 against the background`, () => {
      expect(contrastRatio(litColour(`color-scene-structure-${type}`), background)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    });

    it(`${type}: the lit roof colour has at least 3:1 against the background`, () => {
      expect(night[`color-scene-roof-${type}`], `night roof ${type}`).toBeDefined();
      expect(contrastRatio(litColour(`color-scene-roof-${type}`), background)).toBeGreaterThanOrEqual(MIN_CONTRAST);
    });
  }

  it('keeps the Night light intensities below the Day values', () => {
    expect(Number.parseFloat(night['color-scene-ambient-intensity']!)).toBeLessThan(
      Number.parseFloat(day['color-scene-ambient-intensity']!),
    );
    expect(Number.parseFloat(night['color-scene-hemisphere-intensity']!)).toBeLessThan(
      Number.parseFloat(day['color-scene-hemisphere-intensity']!),
    );
  });
});

describe('only the allowed tokens changed', () => {
  it('keeps the value of every existing Day token', () => {
    const now = dayOverrides();
    for (const [key, value] of Object.entries(DAY_OVERRIDES_BASELINE)) expect(now[key], `day ${key}`).toBe(value);
  });

  it('keeps the value of every Night token that is not in the changed list', () => {
    for (const [key, value] of Object.entries(NIGHT_BASELINE)) {
      if (NIGHT_CHANGED_KEYS.includes(key)) continue;
      expect(night[key], `night ${key}`).toBe(value);
    }
  });

  it('changes only 3D scene tokens in Night', () => {
    for (const key of NIGHT_CHANGED_KEYS) expect(key.startsWith('color-scene-'), key).toBe(true);
    for (const key of NIGHT_CHANGED_KEYS) expect(night[key], `night ${key}`).not.toBe(NIGHT_BASELINE[key]);
  });
});
