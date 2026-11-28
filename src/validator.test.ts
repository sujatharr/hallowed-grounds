import { describe, expect, it } from 'vitest';
import {
  validateAddBed,
  validateCheckDesign,
  validateCreateDesign,
  validatePlacePlant,
  validateSuggestPlants,
} from './validator.js';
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

describe('validateCreateDesign northAngle', () => {
  it('defaults to 0 when omitted', () => {
    const r = validateCreateDesign(createArgs(3));
    expect(r.ok && r.value.northAngle).toBe(0);
  });

  it.each([0, 90, 180.5, 359])('accepts %s', (northAngle) => {
    const r = validateCreateDesign({ ...createArgs(3), northAngle });
    expect(r.ok && r.value.northAngle).toBe(northAngle);
  });

  it.each([-1, 359.5, 360, NaN, Infinity, '90', null])('rejects %s naming northAngle', (northAngle) => {
    const r = validateCreateDesign({ ...createArgs(3), northAngle });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.field).toBe('northAngle');
  });
});

describe('plant tool validators', () => {
  const base = { design_id: DESIGN_ID, bed_id: 'bed-1' };

  it('validateSuggestPlants accepts minimal and full args', () => {
    expect(validateSuggestPlants(base)).toEqual({
      ok: true,
      value: { designId: DESIGN_ID, bedId: 'bed-1' },
    });
    const r = validateSuggestPlants({
      ...base,
      pet_safe: true,
      edible: false,
      native: true,
      low_water: false,
      tags: ['fragrant', 'native'],
    });
    expect(r).toEqual({
      ok: true,
      value: {
        designId: DESIGN_ID,
        bedId: 'bed-1',
        petSafe: true,
        edible: false,
        native: true,
        lowWater: false,
        tags: ['fragrant', 'native'],
      },
    });
  });

  it.each([
    [{ design_id: 'nope', bed_id: 'b' }, 'design_id'],
    [{ ...base, bed_id: '' }, 'bed_id'],
    [{ ...base, pet_safe: 'yes' }, 'pet_safe'],
    [{ ...base, low_water: 1 }, 'low_water'],
    [{ ...base, tags: 'native' }, 'tags'],
  ])('validateSuggestPlants rejects %j', (args, field) => {
    const r = validateSuggestPlants(args);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.field).toBe(field);
  });

  it('validateSuggestPlants lists accepted tags on invalid tag', () => {
    const r = validateSuggestPlants({ ...base, tags: ['spooky'] });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.field).toBe('tags');
      expect(r.error.message).toContain('bee_friendly');
    }
  });

  it('validatePlacePlant accepts valid args', () => {
    expect(validatePlacePlant({ ...base, plant_id: 'basil', position: [1, 2.5] })).toEqual({
      ok: true,
      value: { designId: DESIGN_ID, bedId: 'bed-1', plantId: 'basil', position: [1, 2.5] },
    });
  });

  it.each([
    [[1]],
    [[1, 2, 3]],
    [[1, Infinity]],
    [[NaN, 1]],
    [['1', 2]],
    ['1,2'],
    [undefined],
  ])('validatePlacePlant rejects position %j', (position) => {
    const r = validatePlacePlant({ ...base, plant_id: 'basil', position });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error.field).toBe('position');
  });

  it('validatePlacePlant rejects bad ids', () => {
    const r1 = validatePlacePlant({ ...base, plant_id: '', position: [0, 0] });
    expect(!r1.ok && r1.error.field).toBe('plant_id');
    const r2 = validatePlacePlant({ design_id: DESIGN_ID, plant_id: 'x', position: [0, 0] });
    expect(!r2.ok && r2.error.field).toBe('bed_id');
    const r3 = validatePlacePlant({ ...base, design_id: DESIGN_ID.toUpperCase(), plant_id: 'x', position: [0, 0] });
    expect(!r3.ok && r3.error.field).toBe('design_id');
  });

  it('validateCheckDesign validates design_id', () => {
    expect(validateCheckDesign({ design_id: DESIGN_ID })).toEqual({
      ok: true,
      value: { designId: DESIGN_ID },
    });
    const r = validateCheckDesign({});
    expect(!r.ok && r.error.field).toBe('design_id');
  });
});
