/**
 * Feature: designer-polish
 * **Validates: Requirement 15.3**
 */
import { describe, expect, it } from 'vitest';
import { SUN_BANDS } from './sunBand.js';
import { sunVerdicts } from './sunVerdict.js';
import type { SunClass } from './types.js';

const CLASSES: SunClass[] = ['full', 'part', 'shade'];

describe('sunVerdicts', () => {
  for (const sun of CLASSES) {
    const { min, max } = SUN_BANDS[sun];

    it(`${sun}: no verdict inside the band`, () => {
      const mid = (min + Math.min(max, 12)) / 2;
      expect(sunVerdicts(sun, mid, mid)).toEqual([]);
    });

    it(`${sun}: scorch only when summer hours exceed max + 1`, () => {
      expect(sunVerdicts(sun, max + 1, max).filter((v) => v.kind === 'scorch')).toEqual([]);
      const over = sunVerdicts(sun, max + 1.01, max).filter((v) => v.kind === 'scorch');
      expect(over).toEqual([{ kind: 'scorch', hours: max + 1.01, limit: max }]);
    });

    it(`${sun}: sulk only when the lower season is under min - 1`, () => {
      expect(sunVerdicts(sun, min - 1, min - 1).filter((v) => v.kind === 'sulk')).toEqual([]);
      const low = sunVerdicts(sun, min + 5, min - 1.01).filter((v) => v.kind === 'sulk');
      expect(low).toEqual([{ kind: 'sulk', hours: min - 1.01, need: min }]);
    });
  }

  it('reports the lower of the two seasons for a sulk', () => {
    const v = sunVerdicts('full', 2, 1.5).find((x) => x.kind === 'sulk');
    expect(v).toEqual({ kind: 'sulk', hours: 1.5, need: 6 });
    const w = sunVerdicts('full', 1.5, 2).find((x) => x.kind === 'sulk');
    expect(w).toEqual({ kind: 'sulk', hours: 1.5, need: 6 });
  });

  it('lists scorch before sulk when both apply', () => {
    // A shade plant with 20 h of summer sun and 0 h of winter sun cannot sulk (min 0), so use part sun.
    const verdicts = sunVerdicts('part', 12, 0);
    expect(verdicts.map((v) => v.kind)).toEqual(['scorch', 'sulk']);
  });
});
