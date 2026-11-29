import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { symbolFor, type PlantSymbol } from './symbolFor';

const categoryArb = fc.oneof(
  fc.constantFrom('shrub', 'fruit', 'native', 'flowering', 'herb', 'vegetable', 'groundcover', 'shade'),
  fc.string(),
);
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
      fc.property(categoryArb, spreadArb, seedArb, (category, spread, seed) => {
        expect(symbolFor(category, spread, seed)).toEqual(symbolFor(category, spread, seed));
      }),
      { numRuns: 100 },
    );
  });

  // Feature: plan-visuals, Property 2: symbolFor paths are finite and bounded by spread / 2
  // **Validates: Requirements 1.8**
  it('Property 2: every coordinate is finite and within spread / 2 of the origin', () => {
    fc.assert(
      fc.property(categoryArb, spreadArb, seedArb, (category, spread, seed) => {
        const sym = symbolFor(category, spread, seed);
        const limit = (spread / 2) * (1 + 1e-9);
        for (const path of [sym.body, sym.centre, sym.detail]) {
          const numbers = (path.match(NUMBER) ?? []).map(Number);
          expect(numbers.every(Number.isFinite)).toBe(true);
          for (const [x, y] of pointsOf(path)) {
            expect(Math.hypot(x, y)).toBeLessThanOrEqual(limit);
          }
        }
        expect(sym.body).not.toBe('');
      }),
      { numRuns: 100 },
    );
  });

  // Feature: plan-visuals, Property 3: symbolFor varies across seeds
  // **Validates: Requirements 2.3, 12.6**
  it('Property 3: 20 distinct seeds give at least 2 distinct symbols', () => {
    fc.assert(
      fc.property(
        categoryArb,
        spreadArb,
        fc.uniqueArray(fc.string(), { minLength: 20, maxLength: 20 }),
        (category, spread, seeds) => {
          const distinct = new Set(
            seeds.map((s) => {
              const sym: PlantSymbol = symbolFor(category, spread, s);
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
