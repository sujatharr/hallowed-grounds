import { describe, expect, it } from 'vitest';
import { validateAddBed, validateCreateDesign } from './validator.js';
import type { Point } from './types.js';

const DESIGN_ID = '123e4567-e89b-42d3-a456-426614174000';

const points = (n: number): Point[] => Array.from({ length: n }, (_, i) => [i, i * 2] as Point);

const createArgs = (n: number) => ({
  name: 'Lot',
  postcode: '2000',
  lot_boundary: points(n),
});

const bedArgs = (over: Record<string, unknown>) => ({
  design_id: DESIGN_ID,
  name: 'Bed',
  polygon: points(3),
  surface: 'mulch',
  ...over,
});

describe('validateCreateDesign lot_boundary point count', () => {
  it.each([
    [2, false],
    [3, true],
    [10_000, true],
    [10_001, false],
  ])('%i points -> ok=%s', (n, ok) => {
    const r = validateCreateDesign(createArgs(n));
    expect(r.ok).toBe(ok);
    if (!r.ok) expect(r.error.field).toBe('lot_boundary');
  });
});

describe('validateAddBed polygon point count', () => {
  it.each([
    [2, false],
    [3, true],
    [1000, true],
    [1001, false],
  ])('%i points -> ok=%s', (n, ok) => {
    const r = validateAddBed(bedArgs({ polygon: points(n) }));
    expect(r.ok).toBe(ok);
    if (!r.ok) expect(r.error.field).toBe('polygon');
  });
});

describe('validateAddBed name length', () => {
  it.each([
    [0, false],
    [1, true],
    [100, true],
    [101, false],
  ])('%i characters -> ok=%s', (n, ok) => {
    const r = validateAddBed(bedArgs({ name: 'a'.repeat(n) }));
    expect(r.ok).toBe(ok);
    if (!r.ok) expect(r.error.field).toBe('name');
  });
});
