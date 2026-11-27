import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addBed } from './operations.js';
import { ENCLOSURE_TYPES, OBSTACLE_TYPES } from './types.js';
import type { Bed, Design, Point, StructureType } from './types.js';

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

const NEW_ID = '44444444-4444-4444-8444-444444444444';

// Lot [0,40]x[0,40]. The existing bed is rect(ex, ey, ex+ew, ey+eh), kept at least
// 6 m from every lot edge so test beds placed next to it stay inside the lot.
const existingArb = fc.record({
  ex: fc.integer({ min: 6, max: 20 }),
  ey: fc.integer({ min: 6, max: 20 }),
  ew: fc.integer({ min: 1, max: 8 }),
  eh: fc.integer({ min: 1, max: 8 }),
  name: fc.string({ minLength: 1, maxLength: 100 }),
});

function designWith(e: { ex: number; ey: number; ew: number; eh: number; name: string }): Design {
  const bed: Bed = {
    id: '33333333-3333-4333-8333-333333333333',
    name: e.name,
    polygon: rect(e.ex, e.ey, e.ex + e.ew, e.ey + e.eh),
    surface: 'mulch',
  };
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Yard',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 40, 40),
    structures: [],
    beds: [bed],
    plantPlacements: [],
  };
}

const structureNameArb = fc.stringMatching(/^[A-Za-z][A-Za-z0-9]{0,19}$/);

function designWithStructure(type: StructureType, name: string): Design {
  return {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Yard',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: rect(0, 0, 60, 60),
    structures: [{ id: '55555555-5555-4555-8555-555555555555', name, type, polygon: rect(20, 20, 30, 30) }],
    beds: [],
    plantPlacements: [],
  };
}

describe('addBed enclosure-aware rejection property tests', () => {
  it('Feature: yard-structures-and-enclosures, Property 17: A Bed overlapping an Obstacle is always rejected', () => {
    // **Validates: Requirements 4.2**
    fc.assert(
      fc.property(
        fc.constantFrom(...OBSTACLE_TYPES),
        structureNameArb,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (type, name, w, h, fx, fy) => {
          const x = 20 - w + 0.5 + fx * (10 + w - 1);
          const y = 20 - h + 0.5 + fy * (10 + h - 1);
          const d = designWithStructure(type, name);
          const before = structuredClone(d);
          const r = addBed(d, { name: 'New', polygon: rect(x, y, x + w, y + h), surface: 'mulch' }, NEW_ID);
          expect(r.ok).toBe(false);
          if (r.ok) return;
          expect(r.kind).toBe('structure_overlap');
          expect(r.message).toContain(`"${name}"`);
          expect(d).toEqual(before);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Feature: yard-structures-and-enclosures, Property 18: A Bed partly covered by an Enclosure is always rejected', () => {
    // **Validates: Requirements 4.3**
    fc.assert(
      fc.property(
        fc.constantFrom(...ENCLOSURE_TYPES),
        structureNameArb,
        fc.integer({ min: 2, max: 6 }),
        fc.integer({ min: 1, max: 5 }),
        fc.constantFrom('left', 'right', 'bottom', 'top'),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (type, name, w, h, side, fa, fb) => {
          // Enclosure is [20,30]x[20,30]. The bed straddles one edge: 0.5 to w-0.5 m inside it.
          const inside = 0.5 + fa * (w - 1);
          const along = 20 + fb * (10 - h);
          let poly: Point[];
          if (side === 'left') poly = rect(20 + inside - w, along, 20 + inside, along + h);
          else if (side === 'right') poly = rect(30 - inside, along, 30 - inside + w, along + h);
          else if (side === 'bottom') poly = rect(along, 20 + inside - w, along + h, 20 + inside);
          else poly = rect(along, 30 - inside, along + h, 30 - inside + w);
          const d = designWithStructure(type, name);
          const before = structuredClone(d);
          const r = addBed(d, { name: 'New', polygon: poly, surface: 'mulch' }, NEW_ID);
          expect(r.ok).toBe(false);
          if (r.ok) return;
          expect(r.kind).toBe('structure_overlap');
          expect(r.message).toContain(`"${name}"`);
          expect(r.message).toContain('fully inside it or fully outside it');
          expect(d).toEqual(before);
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe('addBed bed overlap property tests', () => {
  it('Feature: hallowed-grounds-mcp-server, Property 20: Beds that overlap an existing bed are rejected (sharing area)', () => {
    // **Validates: Requirements 5.7, 5.12, 8.3, 10.11**
    fc.assert(
      fc.property(
        existingArb,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (e, w, h, fx, fy) => {
          // Offsets keep at least 0.5 m of overlap on each axis.
          const x = e.ex - w + 0.5 + fx * (e.ew + w - 1);
          const y = e.ey - h + 0.5 + fy * (e.eh + h - 1);
          const d = designWith(e);
          const before = structuredClone(d);
          const r = addBed(d, { name: `${e.name}-new`, polygon: rect(x, y, x + w, y + h), surface: 'mulch' }, NEW_ID);
          expect(r.ok).toBe(false);
          if (r.ok) return;
          expect(r.kind).toBe('bed_overlap');
          expect(r.message.length).toBeLessThanOrEqual(200);
          expect(r.message).toContain('overlaps bed');
          expect(d).toEqual(before);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Feature: hallowed-grounds-mcp-server, Property 20: Beds that overlap an existing bed are rejected (touching only is accepted)', () => {
    // **Validates: Requirements 5.7, 5.12, 10.11**
    fc.assert(
      fc.property(
        existingArb,
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.constantFrom('left', 'right', 'top', 'bottom', 'corner'),
        fc.integer({ min: -4, max: 7 }),
        (e, w, h, side, shift) => {
          let x: number;
          let y: number;
          switch (side) {
            case 'left':
              x = e.ex - w;
              y = e.ey + Math.max(-h + 1, Math.min(shift, e.eh - 1));
              break;
            case 'right':
              x = e.ex + e.ew;
              y = e.ey + Math.max(-h + 1, Math.min(shift, e.eh - 1));
              break;
            case 'bottom':
              y = e.ey - h;
              x = e.ex + Math.max(-w + 1, Math.min(shift, e.ew - 1));
              break;
            case 'top':
              y = e.ey + e.eh;
              x = e.ex + Math.max(-w + 1, Math.min(shift, e.ew - 1));
              break;
            default:
              x = e.ex + e.ew;
              y = e.ey + e.eh;
          }
          const d = designWith(e);
          const r = addBed(d, { name: `${e.name}-new`, polygon: rect(x, y, x + w, y + h), surface: 'mulch' }, NEW_ID);
          expect(r.ok).toBe(true);
          if (r.ok) expect(r.design.beds).toHaveLength(2);
        },
      ),
      { numRuns: 100 },
    );
  });
});