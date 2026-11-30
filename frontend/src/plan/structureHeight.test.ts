import { describe, it, expect } from 'vitest';
import { defaultHeightFor, resolveHeight } from './structureHeight';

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
    expect(resolveHeight({ type: 'greenhouse' })).toBe(0);
    expect(resolveHeight({ type: 'toString' })).toBe(0);
  });

  it('uses an explicit height for an unknown type', () => {
    expect(resolveHeight({ type: 'greenhouse', height: 3 })).toBe(3);
  });
});

// Feature: landscape-elements (task 11.1). Mirrors src/structureHeight.ts DEFAULT_HEIGHTS.
// Validates: Requirements 13.12, 21.8
describe('defaultHeightFor and resolveHeight over all eighteen types', () => {
  const all: Array<[string, number]> = [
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
    ['pool', 0],
    ['pool_fence', 1.2],
    ['garage', 3],
    ['deck', 0.3],
    ['gazebo', 2.7],
    ['louvred_roof', 2.7],
    ['lawn', 0],
  ];

  it('covers eighteen distinct types', () => {
    expect(new Set(all.map(([t]) => t)).size).toBe(18);
  });

  it.each(all)('defaultHeightFor(%s) is %s', (type, expected) => {
    expect(defaultHeightFor(type)).toBe(expected);
  });

  it.each(all)('resolveHeight uses the default for %s', (type, expected) => {
    expect(resolveHeight({ type })).toBe(expected);
  });

  it.each(all)('resolveHeight prefers an explicit height for %s', (type) => {
    expect(resolveHeight({ type, height: 4.5 })).toBe(4.5);
  });

  it('defaultHeightFor returns 0 for an unknown type', () => {
    expect(defaultHeightFor('greenhouse')).toBe(0);
    expect(defaultHeightFor('toString')).toBe(0);
  });
});
