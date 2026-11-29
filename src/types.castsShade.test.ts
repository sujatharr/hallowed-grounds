import { describe, expect, it } from 'vitest';
import { castsShade, ENCLOSURE_TYPES, OBSTACLE_TYPES } from './types.js';

describe('castsShade', () => {
  it.each([...OBSTACLE_TYPES])('is true for obstacle type %s', (type) => {
    expect(castsShade(type)).toBe(true);
  });

  it.each([...ENCLOSURE_TYPES])('is false for enclosure type %s', (type) => {
    expect(castsShade(type)).toBe(false);
  });
});
