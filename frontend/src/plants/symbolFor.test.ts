// Bug condition exploration (plan-visuals-polish task 1). These FAIL on unfixed code.
// Validates: Requirements 1.1, 1.2, 2.1, 2.2
import { describe, expect, it } from 'vitest';
import { formFor, SUNLIT_OFFSET, symbolFor } from './symbolFor';

const FORMS = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'] as const;
const LAYERS = ['outline', 'canopy', 'sunlit', 'branches', 'highlights'] as const;
const NUMBER = /-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi;

function meanPoint(path: string): [number, number] {
  const nums = (path.match(NUMBER) ?? []).map(Number);
  let sx = 0;
  let sy = 0;
  let n = 0;
  for (let i = 0; i + 1 < nums.length; i += 2) {
    sx += nums[i];
    sy += nums[i + 1];
    n++;
  }
  return [sx / n, sy / n];
}

describe('symbolFor layers', () => {
  it.each(FORMS)('gives form %s every layer, non-empty', (form) => {
    const sym = symbolFor(form, 2, 'seed-a') as unknown as Record<string, string>;
    for (const layer of LAYERS) {
      expect(typeof sym[layer], `${form}.${layer}`).toBe('string');
      expect(sym[layer].length, `${form}.${layer}`).toBeGreaterThan(0);
    }
  });

  it('puts the sunlit patch at the fixed top-left offset for any seed', () => {
    expect(SUNLIT_OFFSET[0]).toBeLessThan(0);
    expect(SUNLIT_OFFSET[1]).toBeLessThan(0);
    const spread = 2;
    const R = (spread / 2) * 0.98;
    for (const form of FORMS) {
      for (const seed of ['a', 'b', 'p17', 'zzz']) {
        const sym = symbolFor(form, spread, seed) as unknown as { sunlit: string };
        const [mx, my] = meanPoint(sym.sunlit);
        expect(mx, `${form}/${seed} x`).toBeLessThan(0);
        expect(my, `${form}/${seed} y`).toBeLessThan(0);
        expect(Math.abs(mx - SUNLIT_OFFSET[0] * R), `${form}/${seed} x`).toBeLessThan(0.1 * R);
        expect(Math.abs(my - SUNLIT_OFFSET[1] * R), `${form}/${seed} y`).toBeLessThan(0.1 * R);
      }
    }
  });

  it('draws strappy as a fan of at least 6 blades', () => {
    for (const seed of ['a', 'b', 'c', 'd']) {
      const sym = symbolFor('strappy', 2, seed) as unknown as { outline: string };
      expect((sym.outline.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(6);
    }
  });

  it('draws lavender (flowering) and lilly pilly (canopy) differently', () => {
    const lavender = symbolFor(formFor('flowering', 'shrub'), 1, 'p1');
    const lillyPilly = symbolFor(formFor('canopy', 'shrub'), 1, 'p1');
    expect(formFor('flowering', 'shrub')).not.toBe(formFor('canopy', 'shrub'));
    expect(lavender).not.toEqual(lillyPilly);
  });
});

describe('formFor', () => {
  it('returns a valid form unchanged', () => {
    for (const form of FORMS) expect(formFor(form, 'shade')).toBe(form);
  });

  it('falls back by category when the form is absent or invalid', () => {
    expect(formFor(undefined, 'shrub')).toBe('canopy');
    expect(formFor(undefined, 'fruit')).toBe('canopy');
    expect(formFor(undefined, 'native')).toBe('canopy');
    expect(formFor(undefined, 'flowering')).toBe('flowering');
    expect(formFor(undefined, 'herb')).toBe('herb');
    expect(formFor(undefined, 'vegetable')).toBe('herb');
    expect(formFor(undefined, 'groundcover')).toBe('groundcover');
    expect(formFor(undefined, 'shade')).toBe('fern');
    expect(formFor('tree', 'shade')).toBe('fern');
  });

  it('gives canopy for unknown categories and Object.prototype names', () => {
    expect(formFor(undefined, undefined)).toBe('canopy');
    expect(formFor(undefined, 'toString')).toBe('canopy');
    expect(formFor(undefined, '__proto__')).toBe('canopy');
    expect(formFor(undefined, 'hasOwnProperty')).toBe('canopy');
  });
});
