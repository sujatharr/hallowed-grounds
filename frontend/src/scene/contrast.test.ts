// Feature: designer-polish. **Validates: Requirement 10.12**
import { describe, expect, it } from 'vitest';
import { contrastRatio, parseHex, relativeLuminance } from './contrast';

describe('contrastRatio', () => {
  it('is 21 for black on white and 1 for the same colour', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#336699', '#336699')).toBeCloseTo(1, 9);
  });

  it('is symmetric', () => {
    expect(contrastRatio('#112233', '#ddeeff')).toBeCloseTo(contrastRatio('#ddeeff', '#112233'), 9);
  });

  it('matches WCAG reference pairs', () => {
    // #767676 on white is the usual 4.54:1 reference.
    expect(contrastRatio('#767676', '#ffffff')).toBeCloseTo(4.54, 2);
    // #777777 on white is just under 4.5.
    expect(contrastRatio('#777777', '#ffffff')).toBeLessThan(4.5);
  });

  it('reads short hex colours', () => {
    expect(parseHex('#fff')).toEqual([255, 255, 255]);
    expect(parseHex('#0F0')).toEqual([0, 255, 0]);
    expect(contrastRatio('#000', '#fff')).toBeCloseTo(21, 5);
  });

  it('rejects colours that are not hex literals', () => {
    expect(parseHex('red')).toBeNull();
    expect(parseHex('rgb(0,0,0)')).toBeNull();
    expect(() => relativeLuminance('var(--x)')).toThrow();
  });
});
