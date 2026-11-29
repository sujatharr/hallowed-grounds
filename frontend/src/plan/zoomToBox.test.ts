import { describe, expect, it } from 'vitest';
import { DEFAULT_VIEWPORT, ZOOM_MAX, ZOOM_MIN, zoomToBox } from './zoomMaths';

// Validates: Requirements 27.1, 27.2

const PANEL = { width: 800, height: 600 };
const MARGIN = 24;

/** Where a base screen point lands after the viewport is applied. */
function apply(v: { zoom: number; panX: number; panY: number }, x: number, y: number) {
  return { x: x * v.zoom + v.panX, y: y * v.zoom + v.panY };
}

describe('zoomToBox', () => {
  it('fills the panel inside the margin on the limiting axis and centres the box', () => {
    const box = { x: 100, y: 50, width: 200, height: 100 };
    const v = zoomToBox(box, PANEL, MARGIN, DEFAULT_VIEWPORT);
    // Width limits: (800 - 48) / 200 = 3.76; height would allow (600 - 48) / 100 = 5.52.
    expect(v.zoom).toBeCloseTo(3.76, 8);
    const topLeft = apply(v, box.x, box.y);
    const bottomRight = apply(v, box.x + box.width, box.y + box.height);
    expect(topLeft.x).toBeCloseTo(MARGIN, 6);
    expect(bottomRight.x).toBeCloseTo(PANEL.width - MARGIN, 6);
    expect((topLeft.y + bottomRight.y) / 2).toBeCloseTo(PANEL.height / 2, 6);
  });

  it('uses the height when it is the limiting axis', () => {
    const box = { x: 10, y: 10, width: 100, height: 300 };
    const v = zoomToBox(box, PANEL, MARGIN, DEFAULT_VIEWPORT);
    expect(v.zoom).toBeCloseTo((600 - 2 * MARGIN) / 300, 8);
    const topLeft = apply(v, box.x, box.y);
    const bottomRight = apply(v, box.x + box.width, box.y + box.height);
    expect(topLeft.y).toBeCloseTo(MARGIN, 6);
    expect(bottomRight.y).toBeCloseTo(PANEL.height - MARGIN, 6);
  });

  it('ignores the current viewport', () => {
    const box = { x: 100, y: 50, width: 200, height: 100 };
    const a = zoomToBox(box, PANEL, MARGIN, DEFAULT_VIEWPORT);
    const b = zoomToBox(box, PANEL, MARGIN, { zoom: 3, panX: -40, panY: 17 });
    expect(b).toEqual(a);
  });

  describe('zoom limits (27.2)', () => {
    it('stops at ZOOM_MAX for a tiny box and still centres it', () => {
      const box = { x: 300, y: 200, width: 2, height: 2 };
      const v = zoomToBox(box, PANEL, MARGIN, DEFAULT_VIEWPORT);
      expect(v.zoom).toBe(ZOOM_MAX);
      const c = apply(v, 301, 201);
      expect(c.x).toBeCloseTo(400, 6);
      expect(c.y).toBeCloseTo(300, 6);
    });

    it('stops at ZOOM_MIN for a box much larger than the panel', () => {
      const v = zoomToBox({ x: 0, y: 0, width: 10000, height: 8000 }, PANEL, MARGIN, DEFAULT_VIEWPORT);
      expect(v.zoom).toBe(ZOOM_MIN);
    });

    it('stays within range for a range of sizes', () => {
      for (const size of [0.001, 1, 50, 500, 5000, 1e6]) {
        const v = zoomToBox({ x: 5, y: 5, width: size, height: size }, PANEL, MARGIN, DEFAULT_VIEWPORT);
        expect(v.zoom).toBeGreaterThanOrEqual(ZOOM_MIN);
        expect(v.zoom).toBeLessThanOrEqual(ZOOM_MAX);
      }
    });
  });

  describe('degenerate boxes', () => {
    it('fits a zero-width box on the height axis', () => {
      const v = zoomToBox({ x: 100, y: 100, width: 0, height: 200 }, PANEL, MARGIN, DEFAULT_VIEWPORT);
      expect(v.zoom).toBeCloseTo((600 - 2 * MARGIN) / 200, 8);
      expect(apply(v, 100, 200).x).toBeCloseTo(400, 6);
    });

    it('fits a zero-height box on the width axis', () => {
      const v = zoomToBox({ x: 100, y: 100, width: 200, height: 0 }, PANEL, MARGIN, DEFAULT_VIEWPORT);
      expect(v.zoom).toBeCloseTo((800 - 2 * MARGIN) / 200, 8);
      expect(apply(v, 200, 100).y).toBeCloseTo(300, 6);
    });

    it('uses ZOOM_MAX for a point', () => {
      const v = zoomToBox({ x: 100, y: 100, width: 0, height: 0 }, PANEL, MARGIN, DEFAULT_VIEWPORT);
      expect(v.zoom).toBe(ZOOM_MAX);
    });
  });

  describe('invalid input returns the current viewport', () => {
    const current = { zoom: 2, panX: 5, panY: 6 };
    const box = { x: 0, y: 0, width: 10, height: 10 };

    it('for non-finite numbers', () => {
      expect(zoomToBox({ ...box, x: NaN }, PANEL, MARGIN, current)).toBe(current);
      expect(zoomToBox({ ...box, width: Infinity }, PANEL, MARGIN, current)).toBe(current);
      expect(zoomToBox(box, { width: NaN, height: 600 }, MARGIN, current)).toBe(current);
      expect(zoomToBox(box, PANEL, NaN, current)).toBe(current);
    });

    it('for a negative size or margin', () => {
      expect(zoomToBox({ ...box, width: -1 }, PANEL, MARGIN, current)).toBe(current);
      expect(zoomToBox({ ...box, height: -1 }, PANEL, MARGIN, current)).toBe(current);
      expect(zoomToBox(box, PANEL, -1, current)).toBe(current);
    });

    it('for a panel with no room inside the margin', () => {
      expect(zoomToBox(box, { width: 48, height: 600 }, MARGIN, current)).toBe(current);
      expect(zoomToBox(box, { width: 0, height: 0 }, MARGIN, current)).toBe(current);
    });
  });
});
