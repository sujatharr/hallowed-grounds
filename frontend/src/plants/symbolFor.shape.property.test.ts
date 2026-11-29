import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { formFor, symbolFor, SYMBOL_FORMS, type SymbolForm } from './symbolFor';

const MAPPING: Record<string, SymbolForm> = {
  shrub: 'canopy',
  fruit: 'canopy',
  native: 'canopy',
  flowering: 'flowering',
  herb: 'herb',
  vegetable: 'herb',
  groundcover: 'groundcover',
  shade: 'fern',
};
const KNOWN = Object.keys(MAPPING);

const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;
const subpaths = (s: string): number => count(s, /M/g);
const lobes = (s: string): number => count(s, /Q/g);

const formArb = fc.constantFrom(...SYMBOL_FORMS);
const spreadArb = fc.double({ min: 0.01, max: 20, noNaN: true });
const invalidSpreadArb = fc.oneof(
  fc.constantFrom(NaN, Infinity, -Infinity, 0, -0),
  fc.double({ max: 0, noNaN: true }),
);

describe('symbolFor shape properties', () => {
  // Feature: plan-visuals, Property 4: symbolFor rejects invalid spread
  // **Validates: Requirements 1.9**
  it('Property 4: invalid spread gives empty layers', () => {
    fc.assert(
      fc.property(formArb, invalidSpreadArb, fc.string(), (form, spread, seed) => {
        expect(symbolFor(form, spread, seed)).toEqual({ outline: '', canopy: '', sunlit: '', branches: '', highlights: '' });
      }),
      { numRuns: 100 },
    );
  });

  // Feature: plan-visuals, Property 5: symbolFor form shape invariants
  // **Validates: Requirements 1.3, 1.4, 1.5, 1.6, 1.7**
  it('Property 5: each form has its required shape counts', () => {
    fc.assert(
      fc.property(formArb, spreadArb, fc.string(), (form, spread, seed) => {
        const sym = symbolFor(form, spread, seed);
        if (form === 'canopy' || form === 'flowering') {
          expect(lobes(sym.outline)).toBeGreaterThanOrEqual(6);
          expect(lobes(sym.canopy)).toBeGreaterThanOrEqual(6);
          expect(subpaths(sym.branches)).toBeGreaterThanOrEqual(3);
        }
        if (form === 'flowering') expect(subpaths(sym.highlights)).toBeGreaterThanOrEqual(6);
        if (form === 'herb') expect(subpaths(sym.outline)).toBeGreaterThanOrEqual(3);
        if (form === 'strappy') expect(subpaths(sym.outline)).toBeGreaterThanOrEqual(6);
        if (form === 'groundcover') {
          expect(subpaths(sym.outline)).toBe(1);
          expect(subpaths(sym.highlights)).toBeGreaterThanOrEqual(8);
        }
        if (form === 'fern') expect(subpaths(sym.outline)).toBeGreaterThanOrEqual(5);
      }),
      { numRuns: 100 },
    );
  });

  // Feature: plan-visuals, Property 6: category-to-form mapping is total and defaults safely
  // **Validates: Requirements 1.1, 1.2**
  it('Property 6: formFor follows the mapping and defaults to canopy', () => {
    fc.assert(
      fc.property(fc.oneof(fc.constantFrom(...KNOWN), fc.string(), fc.constantFrom('toString', '__proto__', 'constructor', 'hasOwnProperty')), (cat) => {
        const expected = Object.prototype.hasOwnProperty.call(MAPPING, cat) ? MAPPING[cat] : 'canopy';
        expect(formFor(undefined, cat)).toBe(expected);
      }),
      { numRuns: 100 },
    );
  });

  it('falls back to canopy for an unknown category', () => {
    expect(formFor(undefined, 'cactus')).toBe('canopy');
    expect(formFor(undefined, '')).toBe('canopy');
    expect(symbolFor(formFor(undefined, 'cactus'), 2, 'a')).toEqual(symbolFor(formFor(undefined, 'shrub'), 2, 'a'));
  });
});
