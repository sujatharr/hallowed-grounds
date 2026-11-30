import { describe, it, expect } from 'vitest';

import { styleGroupFor, type StructureStyleGroup } from './structureStyle';

describe('styleGroupFor', () => {
  const expected: Array<[string, StructureStyleGroup]> = [
    ['house', 'house'],
    ['path', 'path'],
    ['fence', 'fence'],
    ['water_tank', 'labelled'],
    ['compost_bin', 'labelled'],
    ['shed', 'labelled'],
    ['patio', 'labelled'],
    ['seating', 'labelled'],
    ['netted_enclosure', 'enclosure'],
    ['shade_house', 'enclosure'],
    ['glasshouse', 'enclosure'],
  ];

  it.each(expected)('maps %s to %s', (type, group) => {
    expect(styleGroupFor(type)).toBe(group);
  });

  it('maps the three enclosure types to enclosure', () => {
    for (const t of ['netted_enclosure', 'shade_house', 'glasshouse']) {
      expect(styleGroupFor(t)).toBe('enclosure');
    }
  });

  it('maps unrecognised types to unknown', () => {
    expect(styleGroupFor('greenhouse')).toBe('unknown');
    expect(styleGroupFor('')).toBe('unknown');
  });
});
