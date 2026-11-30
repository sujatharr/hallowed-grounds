import { describe, expect, it } from 'vitest';
import { castsShade } from './types.js';
import type { Structure } from './types.js';

// Requirements 13.1, 13.2, 13.2a, 13.3, 13.4, 13.10: castsShade reads the whole Structure.
const mk = (type: string, louvreState?: 'open' | 'closed'): Structure =>
  ({ id: 's', name: 's', type, polygon: [[0, 0], [1, 0], [1, 1]], ...(louvreState ? { louvreState } : {}) }) as Structure;

const SHADE_TYPES = [
  'house', 'shed', 'fence', 'water_tank', 'compost_bin', 'seating', 'patio', 'path', 'garage', 'gazebo',
] as const;
const NO_SHADE_TYPES = [
  'netted_enclosure', 'shade_house', 'glasshouse', 'pool', 'pool_fence', 'deck', 'lawn',
] as const;

describe('castsShade(structure)', () => {
  it.each(SHADE_TYPES)('is true for %s', (type) => {
    expect(castsShade(mk(type))).toBe(true);
  });

  it.each(NO_SHADE_TYPES)('is false for %s', (type) => {
    expect(castsShade(mk(type))).toBe(false);
  });

  it('is true for a closed louvred_roof', () => {
    expect(castsShade(mk('louvred_roof', 'closed'))).toBe(true);
  });

  it('is false for an open louvred_roof', () => {
    expect(castsShade(mk('louvred_roof', 'open'))).toBe(false);
  });

  it('is false for a louvred_roof with no louvreState', () => {
    expect(castsShade(mk('louvred_roof'))).toBe(false);
  });

  it('ignores louvreState on non-louvre types', () => {
    expect(castsShade(mk('house', 'open'))).toBe(true);
    expect(castsShade(mk('pool', 'closed'))).toBe(false);
  });
});
