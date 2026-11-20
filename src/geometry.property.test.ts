import { describe, it } from 'vitest';
import fc from 'fast-check';
import { containedIn, sharesInterior } from './geometry.js';
import type { Point } from './types.js';

const RUNS = { numRuns: 100 };

const rect = (x: number, y: number, w: number, h: number): Point[] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
];

interface Scene {
  lot: Point[];
  structure: Point[];
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  W: number;
  H: number;
}

// Rectangular lot at the origin; structure at least 3 m from every lot edge.
const sceneArb: fc.Arbitrary<Scene> = fc
  .record({ W: fc.integer({ min: 12, max: 40 }), H: fc.integer({ min: 12, max: 40 }) })
  .chain(({ W, H }) =>
    fc
      .record({
        sw: fc.integer({ min: 1, max: W - 6 }),
        sh: fc.integer({ min: 1, max: H - 6 }),
      })
      .chain(({ sw, sh }) =>
        fc
          .record({
            sx: fc.integer({ min: 3, max: W - 3 - sw }),
            sy: fc.integer({ min: 3, max: H - 3 - sh }),
          })
          .map(({ sx, sy }) => ({
            lot: rect(0, 0, W, H),
            structure: rect(sx, sy, sw, sh),
            sx,
            sy,
            sw,
            sh,
            W,
            H,
          })),
      ),
  );

const sizeArb = fc.integer({ min: 1, max: 3 });

describe('geometry properties', () => {
  it('Feature: hallowed-grounds-mcp-server, Property 8: beds strictly inside the lot are containedIn the lot (Validates: 5.1, 5.7, 10.2)', () => {
    fc.assert(
      fc.property(
        sceneArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0.5, max: 1, noNaN: true }),
        fc.double({ min: 0.5, max: 1, noNaN: true }),
        (s, fx, fy, fw, fh) => {
          const bw = Math.max(0.5, fw * (s.W - 2));
          const bh = Math.max(0.5, fh * (s.H - 2));
          const x = 0.25 + fx * Math.max(0, s.W - 0.5 - bw - 0.25);
          const y = 0.25 + fy * Math.max(0, s.H - 0.5 - bh - 0.25);
          const bed = rect(x, y, Math.min(bw, s.W - 0.5 - x), Math.min(bh, s.H - 0.5 - y));
          return containedIn(bed, s.lot);
        },
      ),
      RUNS,
    );
  });

  it('Feature: hallowed-grounds-mcp-server, Property 9: beds sharing area with a structure have sharesInterior true (Validates: 5.5, 10.4)', () => {
    fc.assert(
      fc.property(
        sceneArb,
        sizeArb,
        sizeArb,
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.double({ min: 0, max: 1, noNaN: true }),
        (s, bw, bh, fx, fy) => {
          // offsets keep at least 1 m of overlap on each axis
          const ox = Math.round(-bw + 1 + fx * (s.sw - 1 + bw - 1));
          const oy = Math.round(-bh + 1 + fy * (s.sh - 1 + bh - 1));
          const bed = rect(s.sx + ox, s.sy + oy, bw, bh);
          return sharesInterior(bed, s.structure) && sharesInterior(s.structure, bed);
        },
      ),
      RUNS,
    );
  });

  it('Feature: hallowed-grounds-mcp-server, Property 11: beds touching a structure only at an edge or a point do not share interior and stay in the lot (Validates: 5.4, 5.7, 10.4)', () => {
    const edgeTouch = fc
      .tuple(sceneArb, sizeArb, sizeArb, fc.constantFrom('left', 'right', 'top', 'bottom'), fc.double({ min: 0, max: 1, noNaN: true }))
      .map(([s, bw, bh, side, f]) => {
        let bed: Point[];
        if (side === 'left' || side === 'right') {
          const oy = Math.round(-bh + 1 + f * (s.sh - 1 + bh - 1));
          bed = rect(side === 'right' ? s.sx + s.sw : s.sx - bw, s.sy + oy, bw, bh);
        } else {
          const ox = Math.round(-bw + 1 + f * (s.sw - 1 + bw - 1));
          bed = rect(s.sx + ox, side === 'bottom' ? s.sy + s.sh : s.sy - bh, bw, bh);
        }
        return { s, bed };
      });
    const cornerTouch = fc
      .tuple(sceneArb, sizeArb, sizeArb, fc.boolean(), fc.boolean())
      .map(([s, bw, bh, right, bottom]) => ({
        s,
        bed: rect(right ? s.sx + s.sw : s.sx - bw, bottom ? s.sy + s.sh : s.sy - bh, bw, bh),
      }));

    fc.assert(
      fc.property(fc.oneof(edgeTouch, cornerTouch), ({ s, bed }) => {
        return (
          !sharesInterior(bed, s.structure) &&
          !sharesInterior(s.structure, bed) &&
          containedIn(bed, s.lot)
        );
      }),
      RUNS,
    );
  });
});
