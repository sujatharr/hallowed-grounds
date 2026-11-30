/**
 * Feature: designer-polish
 * **Validates: Requirements 9.1, 9.2**
 */
import { describe, expect, it } from 'vitest';
import { formatSunHours } from './sunHours.js';

describe('formatSunHours', () => {
  it('rounds a long decimal to one place', () => {
    expect(formatSunHours(4.183333)).toBe('4.2');
  });

  it('keeps a trailing zero', () => {
    expect(formatSunHours(4)).toBe('4.0');
    expect(formatSunHours(0)).toBe('0.0');
  });

  it('rounds half up on an exact tie', () => {
    expect(formatSunHours(2.25)).toBe('2.3');
    expect(formatSunHours(0.05)).toBe('0.1');
  });

  it('does not show negative zero', () => {
    expect(formatSunHours(-0.04)).toBe('0.0');
    expect(formatSunHours(-0)).toBe('0.0');
  });

  it('keeps the sign of a real negative number', () => {
    expect(formatSunHours(-1.26)).toBe('-1.3');
  });

  it('gives the same text as toFixed(1) for positive numbers', () => {
    for (const n of [0.04, 1.45, 3.14159, 5.95, 11.999, 13]) {
      expect(formatSunHours(n)).toBe(n.toFixed(1));
    }
  });
});
