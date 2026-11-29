import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { formFor, symbolFor, SYMBOL_FORMS, type PlantSymbol } from './symbolFor';

const categoryArb = fc.oneof(
  fc.constantFrom('shrub', 'fruit', 'native', 'flowering', 'herb', 'vegetable', 'groundcover', 'shade'),
  fc.string(),
);
const symbolArb = fc.oneof(fc.constantFrom(...SYMBOL_FORMS), categoryArb.map((c) => formFor(undefined, c)));
const spreadArb = fc.double({ min: 0.01, max: 50, noNaN: true });
const seedArb = fc.string();

const NUMBER = /-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi;

/** Every (x, y) point in a path made of M, L, Q and Z commands. */
function pointsOf(path: string): Array<[number, number]> {
  const nums = (path.match(NUMBER) ?? []).map(Number);
  const pts: Array<[number, number]> = [];
  for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
  return pts;
}

describe('symbolFor', () => {
  // Feature: plan-visuals, Property 1: symbolFor determinism
  // **Validates: Requirements 1.10, 2.2**
  it('Property 1: same arguments give deeply equal symbols', () => {
    fc.assert(
      fc.property(symbolArb, spreadArb, seedArb, (form, spread, seed) => {
        expect(symbolFor(form, spread, seed)).toEqual(symbolFor(form, spread, seed));
      }),
      { numRuns: 100 },
    );
  });

  // Feature: plan-visuals, Property 2: symbolFor paths are finite and bounded by spread / 2
  // **Validates: Requirements 1.8**
  it('Property 2: every coordinate is finite and within spread / 2 of the origin', () => {
    fc.assert(
      fc.property(symbolArb, spreadArb, seedArb, (form, spread, seed) => {
        const sym = symbolFor(form, spread, seed);
        const limit = (spread / 2) * (1 + 1e-9);
        for (const path of [sym.outline, sym.canopy, sym.sunlit, sym.branches, sym.highlights]) {
          const numbers = (path.match(NUMBER) ?? []).map(Number);
          expect(numbers.every(Number.isFinite)).toBe(true);
          for (const [x, y] of pointsOf(path)) {
            expect(Math.hypot(x, y)).toBeLessThanOrEqual(limit);
          }
        }
        expect(sym.outline).not.toBe('');
      }),
      { numRuns: 100 },
    );
  });

  // Feature: plan-visuals, Property 3: symbolFor varies across seeds
  // **Validates: Requirements 2.3, 12.6**
  it('Property 3: 20 distinct seeds give at least 2 distinct symbols', () => {
    fc.assert(
      fc.property(
        symbolArb,
        spreadArb,
        fc.uniqueArray(fc.string(), { minLength: 20, maxLength: 20 }),
        (form, spread, seeds) => {
          const distinct = new Set(
            seeds.map((s) => {
              const sym: PlantSymbol = symbolFor(form, spread, s);
              return JSON.stringify(sym);
            }),
          );
          expect(distinct.size).toBeGreaterThanOrEqual(2);
        },
      ),
      { numRuns: 50 },
    );
  });
});

// Bug condition exploration (plan-visuals-polish task 1). These FAIL on unfixed code.
// Validates: Requirements 1.1, 1.2, 2.1, 2.2
import { SUNLIT_OFFSET } from './symbolFor';

const formArb = fc.constantFrom('canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern');
const LAYER_NAMES = ['outline', 'canopy', 'sunlit', 'branches', 'highlights'] as const;

describe('symbolFor layers (plan-visuals-polish)', () => {
  it('every layer of every form is non-empty, finite and within spread / 2', () => {
    fc.assert(
      fc.property(formArb, fc.double({ min: 0.05, max: 50, noNaN: true }), seedArb, (form, spread, seed) => {
        const sym = symbolFor(form, spread, seed) as unknown as Record<string, string>;
        const limit = (spread / 2) * (1 + 1e-9);
        for (const layer of LAYER_NAMES) {
          expect(typeof sym[layer]).toBe('string');
          expect(sym[layer].length).toBeGreaterThan(0);
          for (const [x, y] of pointsOf(sym[layer])) {
            expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
            expect(Math.hypot(x, y)).toBeLessThanOrEqual(limit);
          }
        }
      }),
      { numRuns: 100 },
    );
  });

  it('the sunlit patch sits at the fixed top-left offset whatever the seed', () => {
    fc.assert(
      fc.property(formArb, fc.double({ min: 0.2, max: 20, noNaN: true }), seedArb, (form, spread, seed) => {
        const sym = symbolFor(form, spread, seed) as unknown as { sunlit: string };
        const pts = pointsOf(sym.sunlit);
        expect(pts.length).toBeGreaterThan(0);
        const mx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
        const my = pts.reduce((a, p) => a + p[1], 0) / pts.length;
        const R = (spread / 2) * 0.98;
        expect(mx).toBeLessThan(0);
        expect(my).toBeLessThan(0);
        expect(Math.abs(mx - SUNLIT_OFFSET[0] * R)).toBeLessThan(0.1 * R);
        expect(Math.abs(my - SUNLIT_OFFSET[1] * R)).toBeLessThan(0.1 * R);
      }),
      { numRuns: 100 },
    );
  });

  it('formFor is total and returns a valid form unchanged', () => {
    const forms = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'];
    fc.assert(
      fc.property(fc.option(fc.string(), { nil: undefined }), fc.option(categoryArb, { nil: undefined }), (form, category) => {
        expect(forms).toContain(formFor(form, category));
        if (form !== undefined && forms.includes(form)) expect(formFor(form, category)).toBe(form);
      }),
      { numRuns: 100 },
    );
  });
});
