import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { arrangeBed } from '../src/arrangeBed.js';
import { layoutRows } from '../src/arrangeRows.js';
import type { Design, Point } from '../src/types.js';

// Bug condition exploration (plan-visuals-polish task 1). These FAIL on unfixed code.
// Validates: Requirements 1.4, 2.4
//
// northAngle 0 means the page bottom is south, so the south vector is (0, -1):
// u runs along page x, and "southern" means lower page y. Positions are rounded to
// 1 mm, and a gap is the difference of two rounded coordinates, so gaps are compared
// within 2.1 mm (a 1 mm tolerance on each coordinate pair).
const SOUTH: Point = [0, -1];
const TOL = 0.0021;

function designFor(w: number, h: number, spreads: number[]): Design {
  return {
    id: 'd',
    name: 'D',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: [
      [-1, -1],
      [w + 1, -1],
      [w + 1, h + 1],
      [-1, h + 1],
    ],
    structures: [],
    beds: [
      {
        id: 'b',
        name: 'B',
        polygon: [
          [0, 0],
          [w, 0],
          [w, h],
          [0, h],
        ],
        surface: 'mulch',
      },
    ],
    plantPlacements: spreads.map((spread, i) => ({
      id: `pl${i}`,
      plantId: 'same',
      bedId: 'b',
      position: [0, 0] as Point,
      spread,
    })),
  };
}

function arrange(design: Design) {
  const r = arrangeBed(design, 'b', { same: 1 }, SOUTH);
  if (!r.ok) throw new Error('did_not_fit');
  return r.design.plantPlacements;
}

describe('Tidy bed rows (1.4, 2.4)', () => {
  it('example: 3 m by 1 m bed with three 0.6 m plants is centred with equal gaps', () => {
    const placed = arrange(designFor(3, 1, [0.6, 0.6, 0.6]));
    const xs = placed.map((p) => p.position[0]).sort((a, b) => a - b);
    const expected = [0.6, 1.5, 2.4];
    xs.forEach((x, i) => expect(Math.abs(x - expected[i])).toBeLessThan(TOL));
    for (const p of placed) expect(Math.abs(p.position[1] - 0.5)).toBeLessThan(TOL);
  });

  it('property: one row has left wall gap = inner gaps = right wall gap', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 30, max: 100 }).map((n) => n / 100),
        fc.integer({ min: 20, max: 300 }).map((n) => n / 100),
        fc.integer({ min: 10, max: 99 }).map((n) => n / 100),
        (n, d, extra, hFrac) => {
          const w = n * d + extra;
          const h = d + hFrac * d; // less than 2d, so only one row can exist
          const placed = arrange(designFor(w, h, Array(n).fill(d)));
          const xs = placed.map((p) => p.position[0]).sort((a, b) => a - b);
          const gaps = [xs[0] - d / 2];
          for (let i = 1; i < n; i++) gaps.push(xs[i] - xs[i - 1] - d);
          gaps.push(w - (xs[n - 1] + d / 2));
          const min = Math.min(...gaps);
          const max = Math.max(...gaps);
          expect(max - min).toBeLessThan(TOL);
        },
      ),
      { numRuns: 50 },
    );
  });

  it('property: two or more rows have equal south, inter-row and north gaps, one v per row', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 3 }),
        fc.integer({ min: 1, max: 3 }),
        fc.integer({ min: 40, max: 100 }).map((n) => n / 100),
        // At least 0.15 d spare across and 0.3 d spare deep: the search runs on a 1 cm grid and
        // fails on beds tighter than that, which is a search limit and not a layout question.
        fc.integer({ min: 15, max: 45 }).map((n) => n / 100),
        fc.integer({ min: 30, max: 60 }).map((n) => n / 100),
        (rowsWanted, perRow, d, eFrac, hFrac) => {
          const w = perRow * d + eFrac * d; // exactly perRow plants fit across
          const h = rowsWanted * d + hFrac * d;
          const placed = arrange(designFor(w, h, Array(rowsWanted * perRow).fill(d)));
          const ys = placed.map((p) => p.position[1]).sort((a, b) => a - b);
          const rows: number[][] = [];
          for (const y of ys) {
            const row = rows[rows.length - 1];
            if (row && Math.abs(row[0] - y) < 0.0011) row.push(y);
            else rows.push([y]);
          }
          expect(rows.length).toBe(rowsWanted);
          const centres = rows.map((r) => r[0]);
          const gaps = [centres[0] - d / 2];
          for (let i = 1; i < centres.length; i++) gaps.push(centres[i] - centres[i - 1] - d);
          gaps.push(h - (centres[centres.length - 1] + d / 2));
          expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(TOL);
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('Tidy bed rows: rotation and fallback (1.4, 2.4)', () => {
  it('property: a rotated south vector gives equal gaps along the row direction', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 359 }),
        fc.integer({ min: 2, max: 4 }),
        (angle, n) => {
          const d = 0.6;
          const w = n * d + 1.2;
          const rad = (angle * Math.PI) / 180;
          const south: Point = [Math.cos(rad), Math.sin(rad)];
          const rowDir: Point = [-south[1], south[0]];
          // Bed is a w by 1 rectangle rotated so its long side runs along rowDir.
          const o: Point = [20, 20];
          const at = (u: number, v: number): Point => [
            o[0] + u * rowDir[0] + v * south[0],
            o[1] + u * rowDir[1] + v * south[1],
          ];
          const design = designFor(1, 1, Array(n).fill(d));
          design.lotBoundary = [
            [-40, -40],
            [80, -40],
            [80, 80],
            [-40, 80],
          ];
          design.beds[0].polygon = [at(0, 0), at(w, 0), at(w, 1), at(0, 1)];
          const r = arrangeBed(design, 'b', { same: 1 }, south);
          if (!r.ok) throw new Error('did_not_fit');
          const us = r.design.plantPlacements
            .map((p) => (p.position[0] - o[0]) * rowDir[0] + (p.position[1] - o[1]) * rowDir[1])
            .sort((a, b) => a - b);
          const gaps = [us[0] - d / 2];
          for (let i = 1; i < n; i++) gaps.push(us[i] - us[i - 1] - d);
          gaps.push(w - (us[n - 1] + d / 2));
          expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(TOL);
        },
      ),
      { numRuns: 30 },
    );
  });

  it('layoutRows returns null when rows are deeper than the bed', () => {
    const row = [{ id: 'a', plantId: 'same', bedId: 'b', position: [0, 0] as Point, spread: 2 }];
    const square: Point[] = [
      [0, 0],
      [3, 0],
      [3, 1],
      [0, 1],
    ];
    expect(layoutRows([row], square, [0, -1], [1, 0])).toBeNull();
  });
});
