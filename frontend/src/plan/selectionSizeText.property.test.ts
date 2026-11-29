import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { Point } from '../api/types';
import { sizeText } from './selectionSizeText';

const ABOUT = 'about ';

/** Axis-aligned rectangle: any start vertex, either winding, with or without a repeated closing vertex. */
const rectangleArb = fc
  .record({
    x: fc.integer({ min: -50, max: 50 }),
    y: fc.integer({ min: -50, max: 50 }),
    w: fc.integer({ min: 1, max: 60 }),
    d: fc.integer({ min: 1, max: 60 }),
    start: fc.integer({ min: 0, max: 3 }),
    reverse: fc.boolean(),
    close: fc.boolean(),
  })
  .map(({ x, y, w, d, start, reverse, close }) => {
    let pts: Point[] = [
      [x, y],
      [x + w, y],
      [x + w, y + d],
      [x, y + d],
    ];
    if (reverse) pts = pts.reverse();
    pts = [...pts.slice(start), ...pts.slice(0, start)];
    if (close) pts.push([pts[0][0], pts[0][1]]);
    return pts;
  });

/** Polygons that are clearly not axis-aligned rectangles: right triangle, L shape, diamond. */
const nonRectangleArb = fc
  .record({
    x: fc.integer({ min: -50, max: 50 }),
    y: fc.integer({ min: -50, max: 50 }),
    w: fc.integer({ min: 2, max: 60 }),
    d: fc.integer({ min: 2, max: 60 }),
    kind: fc.constantFrom('triangle', 'ell', 'diamond'),
    close: fc.boolean(),
  })
  .map(({ x, y, w, d, kind, close }) => {
    let pts: Point[];
    if (kind === 'triangle') {
      pts = [
        [x, y],
        [x + w, y],
        [x, y + d],
      ];
    } else if (kind === 'ell') {
      // Notch out the top-right quarter: bounding box stays w by d.
      const cx = Math.floor(w / 2);
      const cy = Math.floor(d / 2);
      pts = [
        [x, y],
        [x + w, y],
        [x + w, y + cy],
        [x + cx, y + cy],
        [x + cx, y + d],
        [x, y + d],
      ];
    } else {
      pts = [
        [x + Math.floor(w / 2), y],
        [x + w, y + Math.floor(d / 2)],
        [x + Math.floor(w / 2), y + d],
        [x, y + Math.floor(d / 2)],
      ];
      // Force the exact bounding box to w by d for odd sizes.
      pts[1][0] = x + w;
      pts[3][0] = x;
    }
    if (close) pts.push([pts[0][0], pts[0][1]]);
    return pts;
  });

function boundingBox(pts: readonly Point[]) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { w: Math.max(...xs) - Math.min(...xs), d: Math.max(...ys) - Math.min(...ys) };
}

function numbersIn(text: string): number[] {
  return (text.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
}

describe('sizeText properties', () => {
  // Feature: haunted-ui, Property 18: selection size text never exceeds its "about" qualifier incorrectly
  // **Validates: Requirements 18.4, 18.5**
  it('Property 18: "about " prefix appears iff the polygon is not an axis-aligned rectangle, numbers come from the bounding box', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          rectangleArb.map((p) => ({ pts: p, isRect: true })),
          nonRectangleArb.map((p) => ({ pts: p, isRect: false })),
        ),
        ({ pts, isRect }) => {
          const text = sizeText(pts);
          expect(text.startsWith(ABOUT)).toBe(!isRect);
          const { w, d } = boundingBox(pts);
          expect(numbersIn(text)).toEqual([w, d, w * d]);
          expect(text.replace(ABOUT, '')).toBe(`${w} × ${d} m (${w * d} m²)`);
        },
      ),
      { numRuns: 100 },
    );
  });
});
