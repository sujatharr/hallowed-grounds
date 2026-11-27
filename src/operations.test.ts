import { describe, expect, it } from 'vitest';
import { addBed, addStructure, createDesign, removeItem } from './operations.js';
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
    const r = addBed(baseDesign(), { name: 'Herbs', polygon: rect(30, 30, 32, 32), surface: 'mulch' }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe('duplicate_name');
  });

  it('returns outside_lot when the polygon is outside the lot and overlaps a structure', () => {
    // Covers the shed and extends past the top edge (y=15).
    const r = addBed(baseDesign(), { name: 'Big', polygon: rect(7, 4, 13, 16), surface: 'mulch' }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe('outside_lot');
  });

  it('returns structure_overlap naming the structure when inside the lot and overlapping it', () => {
    const r = addBed(baseDesign(), { name: 'Over', polygon: rect(9, 6, 11, 8), surface: 'mulch' }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('structure_overlap');
      expect(r.message).toContain('Garden Shed');
    }
  });

  it('names edge 2 and 1.25 m for a bed overshooting the top edge of a 20x15 lot', () => {
    const r = addBed(baseDesign(), { name: 'Top', polygon: rect(2, 12, 6, 16.25), surface: 'mulch' }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('outside_lot');
      expect(r.message).toContain('1.25 m');
      expect(r.message).toContain('edge 2');
    }
  });

  it('names edge 2 when two edges are crossed and edge 2 has the greater overshoot', () => {
    // Overshoots the right edge (1) by 0.5 and the top edge (2) by 1.25.
    const r = addBed(baseDesign(), { name: 'Corner', polygon: rect(16, 12, 20.5, 16.25), surface: 'mulch' }, NEW_ID);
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
    const r = addBed(d, { name: 'Veg', polygon: rect(14, 2, 18, 6), surface: 'mulch' }, NEW_ID);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.design.beds.map((b) => b.id)).toEqual([before.beds[0]!.id, NEW_ID]);
    expect(d).toEqual(before);
  });
});

describe('createDesign northAngle', () => {
  it('uses the supplied northAngle and defaults to 0', () => {
    const input = { name: 'Lot', postcode: '2000', lotBoundary: rect(0, 0, 20, 15) };
    expect(createDesign({ ...input, northAngle: 90 }, NEW_ID).northAngle).toBe(90);
    expect(createDesign(input, NEW_ID).northAngle).toBe(0);
  });
});

describe('addBed bed overlap', () => {
  // Existing bed "Herbs" is rect(1, 1, 3, 3); the shed is rect(8, 5, 12, 9).
  it('rejects a bed that shares area with an existing bed, naming it', () => {
    const d = baseDesign();
    const before = structuredClone(d);
    const r = addBed(d, { name: 'Over', polygon: rect(2, 2, 4, 4), surface: 'mulch' }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('bed_overlap');
      expect(r.message).toBe('Bed overlaps bed "Herbs"; bed not added.');
      expect(r.message.length).toBeLessThanOrEqual(200);
    }
    expect(d).toEqual(before);
  });

  it('rejects an identical polygon', () => {
    const r = addBed(baseDesign(), { name: 'Same', polygon: rect(1, 1, 3, 3), surface: 'mulch' }, NEW_ID);
    expect(!r.ok && r.kind).toBe('bed_overlap');
  });

  it('accepts a bed that only shares an edge or a corner with an existing bed', () => {
    const edge = addBed(baseDesign(), { name: 'Edge', polygon: rect(3, 1, 5, 3), surface: 'mulch' }, NEW_ID);
    expect(edge.ok).toBe(true);
    const corner = addBed(baseDesign(), { name: 'Corner', polygon: rect(3, 3, 5, 5), surface: 'mulch' }, NEW_ID);
    expect(corner.ok).toBe(true);
  });

  it('reports structure overlap before bed overlap', () => {
    const d = baseDesign();
    d.beds.push({ id: '55555555-5555-4555-8555-555555555555', name: 'Near shed', polygon: rect(12, 5, 14, 9), surface: 'mulch' });
    const r = addBed(d, { name: 'Both', polygon: rect(11, 6, 13, 8), surface: 'mulch' }, NEW_ID);
    expect(!r.ok && r.kind).toBe('structure_overlap');
  });

  it('truncates a long bed name so the warning stays within 200 characters', () => {
    const d = baseDesign();
    d.beds[0]!.name = 'H'.repeat(100);
    const r = addBed(d, { name: 'Over', polygon: rect(2, 2, 4, 4), surface: 'mulch' }, NEW_ID);
    expect(!r.ok && r.message.length).toBeLessThanOrEqual(200);
  });
});

describe('structure and enclosure placement scenarios', () => {
  const BED_ID = '33333333-3333-4333-8333-333333333333';
  const ENC_ID = '66666666-6666-4666-8666-666666666666';
  const OTHER_ID = '77777777-7777-4777-8777-777777777777';

  const withEnclosure = (): Design => {
    const r = addStructure(
      baseDesign(),
      { name: 'Net', type: 'netted_enclosure', polygon: rect(14, 2, 19, 8) },
      ENC_ID,
    );
    if (!r.ok) throw new Error(r.message);
    return r.design;
  };

  it('accepts an enclosure over a bed and sets enclosureId on that bed', () => {
    const r = addStructure(
      baseDesign(),
      { name: 'Net', type: 'netted_enclosure', polygon: rect(0.5, 0.5, 3.5, 3.5) },
      ENC_ID,
    );
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.design.beds.find((b) => b.id === BED_ID)?.enclosureId).toBe(ENC_ID);
  });

  it('rejects an obstacle placed over a bed, naming the bed', () => {
    const d = baseDesign();
    const before = structuredClone(d);
    const r = addStructure(d, { name: 'Tank', type: 'water_tank', polygon: rect(0.5, 0.5, 3.5, 3.5) }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('bed_overlap');
      expect(r.message).toContain('Herbs');
    }
    expect(d).toEqual(before);
  });

  it('rejects an enclosure that covers only part of a bed', () => {
    const r = addStructure(
      baseDesign(),
      { name: 'Net', type: 'netted_enclosure', polygon: rect(2, 0, 5, 2) },
      ENC_ID,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('bed_partial_cover');
      expect(r.message).toContain('Herbs');
      expect(r.message.length).toBeLessThanOrEqual(200);
    }
  });

  it('rejects a bed that is partly inside an enclosure', () => {
    const r = addBed(withEnclosure(), { name: 'Half', polygon: rect(18, 4, 20, 6), surface: 'mulch' }, NEW_ID);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain('Net');
  });

  it('adds a bed fully inside an enclosure with that enclosureId', () => {
    const r = addBed(withEnclosure(), { name: 'Inside', polygon: rect(15, 3, 17, 5), surface: 'mulch' }, NEW_ID);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.design.beds.find((b) => b.id === NEW_ID)?.enclosureId).toBe(ENC_ID);
  });

  it('keeps beds and clears enclosureId when an enclosure is removed', () => {
    const covered = addStructure(
      baseDesign(),
      { name: 'Net', type: 'netted_enclosure', polygon: rect(0.5, 0.5, 3.5, 3.5) },
      ENC_ID,
    );
    if (!covered.ok) throw new Error(covered.message);
    const r = removeItem(covered.design, ENC_ID);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.design.structures.some((s) => s.id === ENC_ID)).toBe(false);
      expect(r.design.beds).toHaveLength(1);
      expect(r.design.beds[0]!.id).toBe(BED_ID);
      expect(r.design.beds[0]!.enclosureId).toBeUndefined();
    }
  });

  it('accepts structures that only touch a bed or another structure along an edge', () => {
    // Herbs is rect(1,1,3,3); the shed is rect(8,5,12,9).
    const nextToBed = addStructure(baseDesign(), { name: 'Tank', type: 'water_tank', polygon: rect(3, 1, 5, 3) }, NEW_ID);
    expect(nextToBed.ok).toBe(true);
    const nextToShed = addStructure(baseDesign(), { name: 'Bin', type: 'compost_bin', polygon: rect(12, 5, 14, 9) }, NEW_ID);
    expect(nextToShed.ok).toBe(true);
    const enclosureNextToBed = addStructure(
      baseDesign(),
      { name: 'Net', type: 'netted_enclosure', polygon: rect(3, 1, 6, 3) },
      ENC_ID,
    );
    expect(enclosureNextToBed.ok).toBe(true);
    if (enclosureNextToBed.ok) expect(enclosureNextToBed.design.beds[0]!.enclosureId).toBeUndefined();
  });

  it('accepts a path inside an enclosure and rejects a shed inside it', () => {
    const path = addStructure(withEnclosure(), { name: 'Track', type: 'path', polygon: rect(15, 3, 17, 5) }, OTHER_ID);
    expect(path.ok).toBe(true);
    const shed = addStructure(withEnclosure(), { name: 'Shed 2', type: 'shed', polygon: rect(15, 3, 17, 5) }, OTHER_ID);
    expect(shed.ok).toBe(false);
    if (!shed.ok) {
      expect(shed.kind).toBe('structure_overlap');
      expect(shed.message).toContain('Net');
    }
  });
});
