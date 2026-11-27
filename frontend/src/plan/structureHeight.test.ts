import { describe, it, expect } from 'vitest';
import { resolveHeight } from './structureHeight';

// Validates: Requirements 14.7
describe('resolveHeight', () => {
  const defaults: Array<[string, number]> = [
    ['house', 5],
    ['shed', 2.5],
    ['fence', 1.8],
    ['glasshouse', 2.5],
    ['shade_house', 2.5],
    ['netted_enclosure', 2],
    ['water_tank', 2],
    ['compost_bin', 1],
    ['seating', 0.5],
    ['patio', 0],
    ['path', 0],
  ];

  it.each(defaults)('uses the default height for %s', (type, expected) => {
    expect(resolveHeight({ type })).toBe(expected);
  });

  it('prefers an explicit height over the default', () => {
    expect(resolveHeight({ type: 'house', height: 7.25 })).toBe(7.25);
  });

  it('honours an explicit height of 0', () => {
    expect(resolveHeight({ type: 'house', height: 0 })).toBe(0);
  });

  it('returns 0 for an unknown type', () => {
    expect(resolveHeight({ type: 'gazebo' })).toBe(0);
    expect(resolveHeight({ type: 'toString' })).toBe(0);
  });

  it('uses an explicit height for an unknown type', () => {
    expect(resolveHeight({ type: 'gazebo', height: 3 })).toBe(3);
  });
});
