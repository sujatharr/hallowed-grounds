import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { seasonReducer, type Season, type SeasonAction } from './season';

const seasonArb = fc.constantFrom<Season>('summer', 'winter');
const actionArb: fc.Arbitrary<SeasonAction> = fc.oneof(
  fc.constant<SeasonAction>({ type: 'toggle' }),
  fc.constant<SeasonAction>({ type: 'design_changed' }),
  seasonArb.map((season): SeasonAction => ({ type: 'set', season })),
);

// Feature: haunted-ui, Property 6: season reducer always yields a valid season, and design_changed always resets to summer
describe('seasonReducer properties', () => {
  /** **Validates: Requirements 9.9, 9.10** */
  it('always yields a valid season', () => {
    fc.assert(
      fc.property(seasonArb, actionArb, (current, action) => {
        expect(['summer', 'winter']).toContain(seasonReducer(current, action));
      }),
      { numRuns: 100 },
    );
  });

  it('design_changed always resets to summer', () => {
    fc.assert(
      fc.property(seasonArb, (current) => {
        expect(seasonReducer(current, { type: 'design_changed' })).toBe('summer');
      }),
      { numRuns: 100 },
    );
  });

  it('toggle twice returns the original season', () => {
    fc.assert(
      fc.property(seasonArb, (current) => {
        const once = seasonReducer(current, { type: 'toggle' });
        expect(seasonReducer(once, { type: 'toggle' })).toBe(current);
      }),
      { numRuns: 100 },
    );
  });
});
