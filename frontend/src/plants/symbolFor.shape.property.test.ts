import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { styleFor, symbolFor, type SymbolStyle } from './symbolFor';

const MAPPING: Record<string, SymbolStyle> = {
  shrub: 'canopy',
  fruit: 'canopy',
  native: 'canopy',
  flowering: 'flowering_canopy',
  herb: 'leaf_cluster',
  vegetable: 'leaf_cluster',
  groundcover: 'stipple_patch',
  shade: 'fronds',
};
const KNOWN = Object.keys(MAPPING);

const count = (s: string, re: RegExp): number => (s.match(re) ?? []).length;
const subpaths = (s: string): number => count(s, /M/g);
const lobes = (s: string): number => count(s, /Q/g);

const spreadArb = fc.double({ min: 0.01, max: 20, noNaN: true });
const invalidSpreadArb = fc.oneof(
  fc.constantFrom(NaN, Infinity, -Infinity, 0, -0),
  fc.double({ max: 0, noNaN: true }),
);

describe('symbolFor shape properties', () => {
  // Feature: plan-visuals, Property 4: symbolFor rejects invalid spread
  // **Validates: Requirements 1.9**
  it('Property 4: invalid spread gives empty body, centre and detail', () => {
    fc.assert(
      fc.property(fc.oneof(fc.constantFrom(...KNOWN), fc.string()), invalidSpreadArb, fc.string(), (cat, spread, seed) => {
        expect(symbolFor(cat, spread, seed)).toEqual({ body: '', centre: '', detail: '' });
      }),
      { numRuns: 100 },
    );
  });

  // Feature: plan-visuals, Property 5: symbolFor style shape invariants
  // **Validates: Requirements 1.3, 1.4, 1.5, 1.6, 1.7**
  it('Property 5: each style has its required shape counts', () => {
    fc.assert(
      fc.property(fc.oneof(fc.constantFrom(...KNOWN), fc.string()), spreadArb, fc.string(), (cat, spread, seed) => {
        const sym = symbolFor(cat, spread, seed);
        const style = styleFor(cat);
        if (style === 'canopy' || style === 'flowering_canopy') {
          expect(lobes(sym.body)).toBeGreaterThanOrEqual(6);
          expect(sym.centre).not.toBe('');
        }
        if (style === 'flowering_canopy') {
          expect(subpaths(sym.detail)).toBeGreaterThanOrEqual(3);
        }
        if (style === 'canopy') {
          expect(sym.detail).toBe('');
        }
        if (style === 'leaf_cluster') {
          expect(subpaths(sym.body)).toBeGreaterThanOrEqual(3);
        }
        if (style === 'stipple_patch') {
          expect(subpaths(sym.body)).toBe(1);
          expect(subpaths(sym.detail)).toBeGreaterThanOrEqual(8);
        }
        if (style === 'fronds') {
          expect(subpaths(sym.body)).toBeGreaterThanOrEqual(5);
        }
      }),
      { numRuns: 100 },
    );
  });

  // Feature: plan-visuals, Property 6: category-to-style mapping is total and defaults safely
  // **Validates: Requirements 1.1, 1.2**
  it('Property 6: styleFor follows the mapping and defaults to canopy', () => {
    fc.assert(
      fc.property(fc.oneof(fc.constantFrom(...KNOWN), fc.string(), fc.constantFrom('toString', '__proto__', 'constructor', 'hasOwnProperty')), (cat) => {
        const expected = Object.prototype.hasOwnProperty.call(MAPPING, cat) ? MAPPING[cat] : 'canopy';
        expect(styleFor(cat)).toBe(expected);
      }),
      { numRuns: 100 },
    );
  });

  it('falls back to canopy for an unknown category', () => {
    expect(styleFor('cactus')).toBe('canopy');
    expect(styleFor('')).toBe('canopy');
    expect(symbolFor('cactus', 2, 'a')).toEqual(symbolFor('shrub', 2, 'a'));
  });
});
