import { describe, expect, it } from 'vitest';
import { DesignSchema } from './schema.js';
import { validateAddBed } from './validator.js';

// Lawn is not a bed surface: areas of the lot without a bed are lawn.

const DESIGN_ID = '123e4567-e89b-42d3-a456-426614174000';
const square = [
  [1, 1],
  [3, 1],
  [3, 3],
  [1, 3],
];

describe('bed surfaces', () => {
  it.each(['mulch', 'gravel'])('accepts %s', (surface) => {
    const r = validateAddBed({ design_id: DESIGN_ID, name: 'Bed', polygon: square, surface });
    expect(r.ok).toBe(true);
  });

  it('rejects lawn, naming the surface field and listing mulch and gravel', () => {
    const r = validateAddBed({ design_id: DESIGN_ID, name: 'Bed', polygon: square, surface: 'lawn' });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.field).toBe('surface');
      expect(r.error.message).toContain('mulch, gravel');
      expect(r.error.message).not.toContain('lawn');
    }
  });

  it('treats a stored bed with a lawn surface as invalid', () => {
    const design = {
      id: DESIGN_ID,
      name: 'Yard',
      postcode: '2000',
      northAngle: 0,
      lotBoundary: [
        [0, 0],
        [10, 0],
        [10, 10],
      ],
      structures: [],
      beds: [{ id: '223e4567-e89b-42d3-a456-426614174000', name: 'Grass', polygon: square, surface: 'lawn' }],
      plantPlacements: [],
    };
    expect(DesignSchema.safeParse(design).success).toBe(false);
    expect(DesignSchema.safeParse({ ...design, beds: [{ ...design.beds[0], surface: 'mulch' }] }).success).toBe(true);
  });
});