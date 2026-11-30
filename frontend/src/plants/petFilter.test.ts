// Feature: designer-polish, Property 26 (example tests). **Validates: Requirements 8.8 to 8.12**
import { describe, expect, it } from 'vitest';
import type { CheckResult, Warning } from '../api/types';
import { plantFillFor } from './plantFill';
import { petFilteredResult, withoutPetToxic } from './petFilter';
import { warningToEffect } from './warningToEffect';

const w = (kind: Warning['kind'], placementId: string): Warning => ({
  plantId: 'p',
  kind,
  message: `${kind} message`,
  placementId,
  bedId: 'b',
});

function result(warnings: Warning[]): CheckResult {
  return {
    beds: [],
    warnings,
    unknownPlantIds: [],
    plants: {},
    location: { lat: -27.47, lon: 153.02, fallback: false },
  };
}

describe('withoutPetToxic', () => {
  const all = result([w('pet_toxic', '1'), w('scorch', '1'), w('pet_unlisted', '2'), w('possum', '3'), w('pet_toxic', '4')]);

  it('removes every pet_toxic warning and nothing else', () => {
    const out = withoutPetToxic(all);
    expect(out.warnings.map((x) => [x.placementId, x.kind])).toEqual([
      ['1', 'scorch'],
      ['2', 'pet_unlisted'],
      ['3', 'possum'],
    ]);
  });

  it('leaves every other field of the result as it was', () => {
    const out = withoutPetToxic(all);
    expect({ ...out, warnings: [] }).toEqual({ ...all, warnings: [] });
  });

  it('does not change the result it was given', () => {
    const before = structuredClone(all);
    withoutPetToxic(all);
    expect(all).toEqual(before);
  });

  it('returns the same object when there is nothing to remove, so React sees no change', () => {
    const clean = result([w('scorch', '1')]);
    expect(withoutPetToxic(clean)).toBe(clean);
  });

  it('leaves the other warning kinds in the same order', () => {
    const out = withoutPetToxic(result([w('sulk', 'a'), w('pet_toxic', 'b'), w('crowding', 'c')]));
    expect(out.warnings.map((x) => x.kind)).toEqual(['sulk', 'crowding']);
  });

  it('removes the skull effect of a plant whose only warning was pet_toxic, and the brown fill if it came from it', () => {
    const before = all.warnings.filter((x) => x.placementId === '4');
    const after = withoutPetToxic(all).warnings.filter((x) => x.placementId === '4');
    expect(before.map((x) => warningToEffect(x.kind))).toContain('skull');
    expect(after).toEqual([]);
    expect(plantFillFor(after.map((x) => x.kind))).toBe('normal');
  });
});

describe('petFilteredResult', () => {
  const withToxic = result([w('pet_toxic', '1'), w('scorch', '2')]);

  it('hides pet_toxic warnings when the design has no pets', () => {
    expect(petFilteredResult(withToxic, false).warnings.map((x) => x.kind)).toEqual(['scorch']);
    expect(petFilteredResult(withToxic, undefined).warnings.map((x) => x.kind)).toEqual(['scorch']);
  });

  it('shows everything as it is when the design has pets', () => {
    expect(petFilteredResult(withToxic, true)).toBe(withToxic);
  });

  it('passes a missing result through', () => {
    expect(petFilteredResult(null, false)).toBeNull();
  });
});
