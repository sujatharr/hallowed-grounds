import { describe, expect, it } from 'vitest';
import { addBed } from './operations.js';
import type { Design, Point } from './types.js';

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

// 20 x 15 lot; edges: 0 = bottom (y=0), 1 = right (x=20), 2 = top (y=15), 3 = left (x=0).
const baseDesign = (): Design => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Garden',
  postcode: '0800',
  northAngle: 0,
  lotBoundary: rect(0, 0, 20, 15),
  structures: [
    { id: '22222222-2222-4222-8222-222222222222', name: 'Garden Shed', type: 'shed', polygon: rect(8, 5, 12, 9) },
  ],
  beds: [{ id: '33333333-3333-4333-8333-333333333333', name: 'Herbs', polygon: rect(1, 1, 3, 3), surface: 'mulch' }],
  plantPlacements: [],
});

const NEW_ID = '44444444-4444-4444-8444-444444444444';

describe('addBed rule order and warnings', () => {
  it('returns duplicate_name when the name is a duplicate and the polygon is outside the lot', () => {
    const r = addBed(baseDesign(), { name: 'Herbs', polygon: rect(30, 30, 32, 32), surface: 'lawn' }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe('duplicate_name');
  });

  it('returns outside_lot when the polygon is outside the lot and overlaps a structure', () => {
    // Covers the shed and extends past the top edge (y=15).
    const r = addBed(baseDesign(), { name: 'Big', polygon: rect(7, 4, 13, 16), surface: 'lawn' }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe('outside_lot');
  });

  it('returns structure_overlap naming the structure when inside the lot and overlapping it', () => {
    const r = addBed(baseDesign(), { name: 'Over', polygon: rect(9, 6, 11, 8), surface: 'lawn' }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('structure_overlap');
      expect(r.message).toContain('Garden Shed');
    }
  });

  it('names edge 2 and 1.25 m for a bed overshooting the top edge of a 20x15 lot', () => {
    const r = addBed(baseDesign(), { name: 'Top', polygon: rect(2, 12, 6, 16.25), surface: 'lawn' }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('outside_lot');
      expect(r.message).toContain('1.25 m');
      expect(r.message).toContain('edge 2');
    }
  });

  it('names edge 2 when two edges are crossed and edge 2 has the greater overshoot', () => {
    // Overshoots the right edge (1) by 0.5 and the top edge (2) by 1.25.
    const r = addBed(baseDesign(), { name: 'Corner', polygon: rect(16, 12, 20.5, 16.25), surface: 'lawn' }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('outside_lot');
      expect(r.message).toContain('1.25 m');
      expect(r.message).toContain('edge 2');
      expect(r.message).not.toContain('edge 1');
    }
  });

  it('adds a valid bed without mutating the input design', () => {
    const d = baseDesign();
    const before = structuredClone(d);
    const r = addBed(d, { name: 'Lawn', polygon: rect(14, 2, 18, 6), surface: 'lawn' }, NEW_ID);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.design.beds.map((b) => b.id)).toEqual([before.beds[0]!.id, NEW_ID]);
    expect(d).toEqual(before);
  });
});
