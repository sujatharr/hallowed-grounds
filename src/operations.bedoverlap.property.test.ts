import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addBed } from './operations.js';
import type { Bed, Design, Point } from './types.js';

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