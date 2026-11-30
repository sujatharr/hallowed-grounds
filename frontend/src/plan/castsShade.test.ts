import { describe, it, expect } from 'vitest';
import { castsShade } from './castsShade';

// Feature: landscape-elements (task 11.1). Mirrors castsShade in src/types.ts.
// Validates: Requirements 13.12, 13.13, 21.14
describe('castsShade (frontend mirror)', () => {
  const alwaysShade = [
    'house', 'shed', 'fence', 'water_tank', 'compost_bin', 'seating',
    'patio', 'path', 'garage', 'gazebo',
  ];
  const neverShade = [
    'glasshouse', 'shade_house', 'netted_enclosure',
    'pool', 'pool_fence', 'deck', 'lawn',
  ];

  it('covers all eighteen types once louvred_roof is added', () => {
    expect(alwaysShade.length + neverShade.length + 1).toBe(18);
  });

  it.each(alwaysShade)('%s casts shade with no state, open or closed', (type) => {
    expect(castsShade({ type })).toBe(true);
    expect(castsShade({ type, louvreState: 'open' })).toBe(true);
    expect(castsShade({ type, louvreState: 'closed' })).toBe(true);
  });

  it.each(neverShade)('%s never casts shade', (type) => {
    expect(castsShade({ type })).toBe(false);
    expect(castsShade({ type, louvreState: 'open' })).toBe(false);
    expect(castsShade({ type, louvreState: 'closed' })).toBe(false);
  });

  it('a closed louvred_roof casts shade', () => {
    expect(castsShade({ type: 'louvred_roof', louvreState: 'closed' })).toBe(true);
  });

  it('an open louvred_roof does not cast shade', () => {
    expect(castsShade({ type: 'louvred_roof', louvreState: 'open' })).toBe(false);
  });

  it('a louvred_roof with no state does not cast shade', () => {
    expect(castsShade({ type: 'louvred_roof' })).toBe(false);
  });
});
