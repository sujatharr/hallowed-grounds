import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import { PlanView } from './PlanView';
import { ZOOM_MAX } from './zoomMaths';
import type { Design } from '../api/types';

// Validates: Requirements 27.1, 27.2, 27.3

// Panel 800 x 600, margin 24 (the fallback), lot 20 x 10 m: base scale 37.6 px/m, panel centre (400, 300).
const PANEL = { width: 800, height: 600 };
const MARGIN = 24;
const BASE_SCALE = 37.6;

type Pt = [number, number];

function makeDesign(bedPolygon: Pt[]): Design {
  return {
    id: 'd1',
    name: 'Yard',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ],
    structures: [],
    beds: [{ id: 'b1', name: 'Bed', surface: 'mulch', polygon: bedPolygon }],
    plantPlacements: [],
  } as unknown as Design;
}

function bedBox(container: HTMLElement) {
  const pts = container
    .querySelector('[data-testid="bed"] polygon')!
    .getAttribute('points')!
    .split(' ')
    .map((p) => p.split(',').map(Number));
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

function lotWidth(container: HTMLElement) {
  const pts = container
    .querySelector('.plan-view__lot')!
    .getAttribute('points')!
    .split(' ')
    .map((p) => Number(p.split(',')[0]));
  return Math.max(...pts) - Math.min(...pts);
}

function dblclickBed(container: HTMLElement) {
  fireEvent.doubleClick(container.querySelector('[data-testid="bed"]')!);
}

function setReducedMotion(on: boolean) {
  const original = window.matchMedia;
  window.matchMedia = ((query: string) => ({
    matches: on && query.includes('reduce'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

describe('PlanView double-click zoom to a bed', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      ...PANEL, x: 0, y: 0, top: 0, left: 0, right: PANEL.width, bottom: PANEL.height, toJSON: () => ({}),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('makes the bed fill the panel inside the margin and centres it (27.1)', () => {
    const { container } = render(
      <PlanView design={makeDesign([[1, 1], [8, 1], [8, 8], [1, 8]])} />,
    );
    dblclickBed(container);
    const box = bedBox(container);
    // The 7 m square is height-limited: (600 - 48) px tall, centred on the panel.
    expect(box.bottom - box.top).toBeCloseTo(PANEL.height - 2 * MARGIN, 4);
    expect(box.top).toBeCloseTo(MARGIN, 4);
    expect(box.bottom).toBeCloseTo(PANEL.height - MARGIN, 4);
    expect((box.left + box.right) / 2).toBeCloseTo(PANEL.width / 2, 4);
    expect(box.left).toBeGreaterThanOrEqual(MARGIN);
    expect(box.right).toBeLessThanOrEqual(PANEL.width - MARGIN);
  });

  it('fits a wide bed on the width axis', () => {
    const { container } = render(
      <PlanView design={makeDesign([[2, 4], [18, 4], [18, 6], [2, 6]])} />,
    );
    dblclickBed(container);
    const box = bedBox(container);
    expect(box.left).toBeCloseTo(MARGIN, 4);
    expect(box.right).toBeCloseTo(PANEL.width - MARGIN, 4);
    expect((box.top + box.bottom) / 2).toBeCloseTo(PANEL.height / 2, 4);
  });

  it('works from an already zoomed viewport', () => {
    const { container } = render(
      <PlanView design={makeDesign([[1, 1], [8, 1], [8, 8], [1, 8]])} />,
    );
    const lot0 = lotWidth(container);
    fireEvent.wheel(container.querySelector('svg.plan-view__svg')!, { deltaY: -300, clientX: 100, clientY: 100 });
    expect(lotWidth(container)).toBeGreaterThan(lot0);
    dblclickBed(container);
    const box = bedBox(container);
    expect(box.top).toBeCloseTo(MARGIN, 4);
    expect(box.bottom).toBeCloseTo(PANEL.height - MARGIN, 4);
  });

  it('stops at the maximum zoom for a tiny bed and keeps it centred (27.2)', () => {
    const { container } = render(
      <PlanView design={makeDesign([[5, 4], [5.1, 4], [5.1, 4.1], [5, 4.1]])} />,
    );
    dblclickBed(container);
    expect(lotWidth(container)).toBeCloseTo(20 * BASE_SCALE * ZOOM_MAX, 3);
    const box = bedBox(container);
    expect(box.right - box.left).toBeCloseTo(0.1 * BASE_SCALE * ZOOM_MAX, 3);
    expect((box.left + box.right) / 2).toBeCloseTo(PANEL.width / 2, 3);
    expect((box.top + box.bottom) / 2).toBeCloseTo(PANEL.height / 2, 3);
  });

  it('does nothing for a bed with fewer than three points', () => {
    const { container } = render(<PlanView design={makeDesign([[1, 1], [8, 1]])} />);
    // Beds with fewer than three points are not drawn, so there is nothing to double-click.
    expect(container.querySelector('[data-testid="bed"]')).toBeNull();
    expect(lotWidth(container)).toBeCloseTo(20 * BASE_SCALE, 4);
  });

  it('applies the change immediately under reduced motion, with no timers advanced (27.3)', () => {
    const restore = setReducedMotion(true);
    vi.useFakeTimers();
    try {
      const { container } = render(
        <PlanView design={makeDesign([[1, 1], [8, 1], [8, 8], [1, 8]])} />,
      );
      expect(container.querySelector('[data-testid="fog-layer"]')?.getAttribute('data-reduced-motion')).toBe('true');
      dblclickBed(container);
      const box = bedBox(container);
      expect(box.top).toBeCloseTo(MARGIN, 4);
      expect(box.bottom).toBeCloseTo(PANEL.height - MARGIN, 4);
    } finally {
      vi.useRealTimers();
      restore();
    }
  });

  it('applies the change immediately when motion is allowed too (27.3)', () => {
    const restore = setReducedMotion(false);
    try {
      const { container } = render(
        <PlanView design={makeDesign([[1, 1], [8, 1], [8, 8], [1, 8]])} />,
      );
      dblclickBed(container);
      expect(bedBox(container).top).toBeCloseTo(MARGIN, 4);
    } finally {
      restore();
    }
  });
});
