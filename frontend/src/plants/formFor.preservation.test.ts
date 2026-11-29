// Preservation (plan-visuals-polish task 2). PASSES on unfixed code.
// Validates: Requirements 3.4
//
// Pins the category-to-form fallback that replaced the old `styleFor` mapping (the old style is shown
// next to each row for the record).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formFor } from './symbolFor';

// category -> expected form (the old style is shown next to it for the record).
const TABLE: ReadonlyArray<readonly [category: string, style: string, form: string]> = [
  ['shrub', 'canopy', 'canopy'],
  ['fruit', 'canopy', 'canopy'],
  ['native', 'canopy', 'canopy'],
  ['flowering', 'flowering_canopy', 'flowering'],
  ['herb', 'leaf_cluster', 'herb'],
  ['vegetable', 'leaf_cluster', 'herb'],
  ['groundcover', 'stipple_patch', 'groundcover'],
  ['shade', 'fronds', 'fern'],
];

// Unknown names and Object.prototype names all fall back to canopy.
const FALLBACK_NAMES = ['', 'unknown', 'toString', 'constructor', 'hasOwnProperty', 'valueOf', '__proto__'];

const formOf = (category: string): string => formFor(undefined, category);

describe('category fallback mapping (no form)', () => {
  it.each(TABLE)('%s (old style %s) maps to form %s', (category, _style, form) => {
    expect(formOf(category)).toBe(form);
  });

  it.each(FALLBACK_NAMES)('unknown or prototype name %j falls back to canopy', (name) => {
    expect(formOf(name)).toBe('canopy');
  });

  it('maps any string outside the table to canopy', () => {
    const known = new Set(TABLE.map((r) => r[0]));
    fc.assert(
      fc.property(fc.string(), (s) => {
        fc.pre(!known.has(s));
        expect(formOf(s)).toBe('canopy');
      }),
    );
  });
});
