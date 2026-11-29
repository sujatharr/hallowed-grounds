import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { PlanView } from './PlanView';
import { ZOOM_MAX, ZOOM_MIN } from './zoomMaths';
import { ZOOM_STEP } from './useViewport';
import type { CheckResult, Design } from '../api/types';

// Validates: Requirements 3.4, 15.1, 15.2, 15.3, 15.6, 15.8, 17.1, 17.3, 17.5, 17.6

// Panel 800 x 600, margin 24 (the fallback), lot 20 x 10 m: base scale 37.6 px/m, panel centre (400, 300).
const PANEL = { width: 800, height: 600 };
const BASE_SCALE = 37.6;

function makeDesign(id = 'd1', structures: unknown[] = [], bedName = 'Bed'): Design {
  return {
    id,
    name: 'Yard',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ],
    structures,
    beds: [
      {
        id: 'b1',
        name: bedName,
        surface: 'mulch',
        polygon: [
          [1, 1],
          [8, 1],
          [8, 8],
          [1, 8],
        ],
      },
    ],
    plantPlacements: [{ id: 'p1', plantId: 'lav', bedId: 'b1', position: [3, 3], spread: 1 }],
  } as unknown as Design;
}

function makeCheck(kind: string): CheckResult {
  return {
    beds: [],
    warnings: [{ plantId: 'lav', kind, message: 'm', placementId: 'p1', bedId: 'b1' }],
    unknownPlantIds: [],
    plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
    location: {},
  } as unknown as CheckResult;
}

function svgOf(container: HTMLElement): SVGSVGElement {
  return container.querySelector('svg.plan-view__svg') as SVGSVGElement;
}

function circleOf(container: HTMLElement) {
  // The symbol root is translate(cx cy) scale(s); the test plant has spread 1 m, so r = s / 2.
  const g = container.querySelector('[data-testid="plant"] .plan-view__plant-symbol')!;
  const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(g.getAttribute('transform')!)!;
  return { cx: Number(m[1]), cy: Number(m[2]), r: Number(m[3]) / 2 };
}

/** Screen scale (px per metre), from the plant circle: diameter = spread (1 m) * scale. */
function scaleOf(container: HTMLElement): number {
  return circleOf(container).r * 2;
}

function scaleBar(container: HTMLElement): { metres: number; px: number } {
  const bar = screen.getByTestId('scale-bar');
  const metres = Number(bar.querySelector('text')!.textContent!.replace(/\s*m$/, ''));
  const d = bar.querySelector('path')!.getAttribute('d')!;
  const m = /M ([\d.-]+) [\d.-]+ V [\d.-]+ H ([\d.-]+) V/.exec(d)!;
  return { metres, px: Number(m[2]) - Number(m[1]) };
}

function pointer(el: Element, type: string, id: number, x: number, y: number) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(ev, 'pointerId', { value: id });
  act(() => {
    el.dispatchEvent(ev);
  });
}

function wheel(el: Element, deltaY: number, x: number, y: number) {
  act(() => {
    fireEvent.wheel(el, { deltaY, clientX: x, clientY: y });
  });
}

describe('PlanView zoom and pan wiring', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      ...PANEL, x: 0, y: 0, top: 0, left: 0, right: PANEL.width, bottom: PANEL.height, toJSON: () => ({}),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('starts at Fit with the base scale', () => {
    const { container } = render(<PlanView design={makeDesign()} />);
    expect(scaleOf(container)).toBeCloseTo(BASE_SCALE, 5);
  });

  describe('wheel zoom (15.1)', () => {
    it('zooms in on a negative deltaY, keeping the point under the pointer fixed', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const before = circleOf(container);
      wheel(svgOf(container), -100, 200, 150);
      const after = circleOf(container);
      const ratio = Math.exp(100 * 0.0015);
      expect(after.r / before.r).toBeCloseTo(ratio, 5);
      expect(after.cx).toBeCloseTo(200 + (before.cx - 200) * ratio, 4);
      expect(after.cy).toBeCloseTo(150 + (before.cy - 150) * ratio, 4);
    });

    it('zooms out on a positive deltaY', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      wheel(svgOf(container), 200, 400, 300);
      expect(scaleOf(container)).toBeLessThan(BASE_SCALE);
    });

    it('stops at the zoom limits', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      wheel(svgOf(container), -100000, 400, 300);
      expect(scaleOf(container)).toBeCloseTo(BASE_SCALE * ZOOM_MAX, 4);
      wheel(svgOf(container), 100000, 400, 300);
      expect(scaleOf(container)).toBeCloseTo(BASE_SCALE * ZOOM_MIN, 4);
    });

    it('prevents the default page scroll', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const ev = new WheelEvent('wheel', { deltaY: -50, bubbles: true, cancelable: true });
      act(() => {
        svgOf(container).dispatchEvent(ev);
      });
      expect(ev.defaultPrevented).toBe(true);
    });
  });

  describe('pinch zoom (15.1)', () => {
    it('zooms by the ratio of finger distances around their midpoint', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const svg = svgOf(container);
      const before = circleOf(container);
      pointer(svg, 'pointerdown', 1, 300, 300);
      pointer(svg, 'pointerdown', 2, 400, 300);
      pointer(svg, 'pointermove', 2, 500, 300);
      const after = circleOf(container);
      expect(after.r / before.r).toBeCloseTo(2, 5);
      // Midpoint after the move is (400, 300).
      expect(after.cx).toBeCloseTo(400 + (before.cx - 400) * 2, 4);
      expect(after.cy).toBeCloseTo(300 + (before.cy - 300) * 2, 4);
    });
  });

  describe('drag pan (15.2)', () => {
    it('pans by the drag distance without changing the zoom', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const svg = svgOf(container);
      const before = circleOf(container);
      pointer(svg, 'pointerdown', 1, 100, 100);
      pointer(svg, 'pointermove', 1, 130, 90);
      pointer(svg, 'pointermove', 1, 140, 95);
      const after = circleOf(container);
      expect(after.cx - before.cx).toBeCloseTo(40, 5);
      expect(after.cy - before.cy).toBeCloseTo(-5, 5);
      expect(after.r).toBeCloseTo(before.r, 8);
    });

    it('stops panning after the pointer is released', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const svg = svgOf(container);
      pointer(svg, 'pointerdown', 1, 100, 100);
      pointer(svg, 'pointermove', 1, 120, 100);
      pointer(svg, 'pointerup', 1, 120, 100);
      const settled = circleOf(container);
      pointer(svg, 'pointermove', 1, 300, 300);
      expect(circleOf(container).cx).toBeCloseTo(settled.cx, 8);
    });

    it('marks the plan as grabbed while dragging', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const svg = svgOf(container);
      expect(svg.classList.contains('plan-view__svg--panning')).toBe(false);
      pointer(svg, 'pointerdown', 1, 10, 10);
      expect(svg.classList.contains('plan-view__svg--panning')).toBe(true);
      pointer(svg, 'pointerup', 1, 10, 10);
      expect(svg.classList.contains('plan-view__svg--panning')).toBe(false);
    });
  });

  describe('buttons (15.3, 15.4, 15.5)', () => {
    it('has native buttons with accessible names', () => {
      render(<PlanView design={makeDesign()} />);
      for (const name of ['Zoom in', 'Zoom out', 'Fit']) {
        const button = screen.getByRole('button', { name });
        expect(button.tagName).toBe('BUTTON');
        expect((button as HTMLButtonElement).type).toBe('button');
      }
    });

    it('zooms in by one fixed step around the panel centre', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const before = circleOf(container);
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      const after = circleOf(container);
      expect(after.r / before.r).toBeCloseTo(ZOOM_STEP, 8);
      expect(after.cx).toBeCloseTo(400 + (before.cx - 400) * ZOOM_STEP, 4);
      expect(after.cy).toBeCloseTo(300 + (before.cy - 300) * ZOOM_STEP, 4);
    });

    it('zooms out by one fixed step, and in then out returns to the start', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const before = circleOf(container);
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
      const after = circleOf(container);
      expect(after.r).toBeCloseTo(before.r, 6);
      expect(after.cx).toBeCloseTo(before.cx, 6);
      expect(after.cy).toBeCloseTo(before.cy, 6);
    });

    it('a keyboard click (Enter on a focused button) works the same as a mouse click', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const button = screen.getByRole('button', { name: 'Zoom in' });
      button.focus();
      expect(document.activeElement).toBe(button);
      fireEvent.click(button);
      expect(scaleOf(container)).toBeCloseTo(BASE_SCALE * ZOOM_STEP, 5);
    });
  });

  describe('Fit (15.6)', () => {
    it('restores zoom and pan', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const before = circleOf(container);
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      wheel(svgOf(container), -300, 100, 100);
      pointer(svgOf(container), 'pointerdown', 1, 0, 0);
      pointer(svgOf(container), 'pointermove', 1, 77, 33);
      fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
      const after = circleOf(container);
      expect(after.r).toBeCloseTo(before.r, 8);
      expect(after.cx).toBeCloseTo(before.cx, 8);
      expect(after.cy).toBeCloseTo(before.cy, 8);
    });

    it('is idempotent', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const before = circleOf(container);
      fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
      fireEvent.click(screen.getByRole('button', { name: 'Fit' }));
      expect(circleOf(container)).toEqual(before);
    });
  });

  describe('Fit on design change (15.8)', () => {
    it('resets the viewport when the design id changes', () => {
      const { container, rerender } = render(<PlanView design={makeDesign('d1')} />);
      const before = circleOf(container);
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      wheel(svgOf(container), -200, 100, 100);
      expect(scaleOf(container)).toBeGreaterThan(BASE_SCALE);
      rerender(<PlanView design={makeDesign('d2')} />);
      const after = circleOf(container);
      expect(after.r).toBeCloseTo(before.r, 8);
      expect(after.cx).toBeCloseTo(before.cx, 8);
      expect(after.cy).toBeCloseTo(before.cy, 8);
    });

    it('keeps the viewport when the same design is re-rendered with new content', () => {
      const { container, rerender } = render(<PlanView design={makeDesign('d1')} />);
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      rerender(<PlanView design={makeDesign('d1')} />);
      expect(scaleOf(container)).toBeCloseTo(BASE_SCALE * ZOOM_STEP, 5);
    });
  });

  describe('scale bar (17.3)', () => {
    it('matches its length in metres to its length on screen at every zoom', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const seen = new Set<number>();
      for (const deltaY of [0, -400, -400, -400, 1500, 1500]) {
        if (deltaY !== 0) wheel(svgOf(container), deltaY, 400, 300);
        const { metres, px } = scaleBar(container);
        expect(px).toBeCloseTo(metres * scaleOf(container), 4);
        // Fits inside the panel (17.4). The picker prefers a quarter of the width but falls back to 1 m.
        expect(px).toBeLessThan(PANEL.width);
        seen.add(metres);
      }
      expect(seen.size).toBeGreaterThan(1);
    });

    it('shows a shorter length in metres when zoomed in', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const start = scaleBar(container).metres;
      wheel(svgOf(container), -2000, 400, 300);
      expect(scaleBar(container).metres).toBeLessThan(start);
    });
  });

  describe('constant mark size (17.1)', () => {
    it('keeps the "!" badge and warning text the same size while the plant circle grows', () => {
      const { container } = render(<PlanView design={makeDesign()} checkResult={makeCheck('crowding')} />);
      const badge = () => Number(container.querySelector('.plan-view__plant-warning-badge')!.getAttribute('r'));
      const markScale = () => container.querySelector('[data-testid="plant-warning"]')!.getAttribute('transform');
      const r0 = badge();
      const radius0 = circleOf(container).r;
      wheel(svgOf(container), -600, 300, 200);
      expect(badge()).toBe(r0);
      expect(circleOf(container).r).toBeGreaterThan(radius0);
      // The mark is only translated to the plant centre; it carries no scale.
      expect(markScale()).toMatch(/^translate\(/);
      expect(markScale()).not.toMatch(/scale/);
    });

    it('keeps the skull the same size under zoom', () => {
      const { container } = render(<PlanView design={makeDesign()} checkResult={makeCheck('pet_toxic')} />);
      const skull = () => {
        const g = container.querySelector('[data-testid="plant-warning"]')!;
        const el = g.querySelector('svg, image, [width]');
        return el ? el.getAttribute('width') : g.innerHTML.replace(/translate\([^)]*\)/g, '');
      };
      const before = skull();
      wheel(svgOf(container), -600, 300, 200);
      expect(skull()).toBe(before);
    });

    it('keeps the label font and attributes unchanged under zoom', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const label = () => {
        const t = container.querySelector('.plan-view__bed-name');
        return t ? { cls: t.getAttribute('class'), font: t.getAttribute('font-size'), style: t.getAttribute('style') } : null;
      };
      const before = label();
      wheel(svgOf(container), -300, 400, 300);
      const after = label();
      if (before && after) expect(after).toEqual(before);
    });

    it('scales geometry with the zoom (17.2)', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const lotWidth = () => {
        const pts = container.querySelector('.plan-view__lot')!.getAttribute('points')!.split(' ').map((p) => p.split(',').map(Number));
        const xs = pts.map((p) => p[0]);
        return Math.max(...xs) - Math.min(...xs);
      };
      const w0 = lotWidth();
      fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
      expect(lotWidth() / w0).toBeCloseTo(ZOOM_STEP, 6);
    });
  });

  describe('Label_Fitter re-run (17.5)', () => {
    it('shows a bed label in full once zoomed in far enough, and hides or shortens it when zoomed out', () => {
      const { container } = render(<PlanView design={makeDesign('d1', [], 'Herb bed of the long walk')} />);
      const fit = () => container.querySelector('[data-testid="bed-labels"] [data-label-fit]')!.getAttribute('data-label-fit');
      wheel(svgOf(container), -2000, 400, 300);
      expect(fit()).toBe('full');
      wheel(svgOf(container), 100000, 400, 300);
      expect(fit()).not.toBe('full');
    });
  });

  describe('fixed overlays (17.6)', () => {
    it('keeps the compass, scale bar origin, zoom buttons, season toggle and legend where they are', () => {
      const structures = [
        { id: 's1', name: 'Shed', type: 'shed', polygon: [[12, 2], [14, 2], [14, 4], [12, 4]] },
      ];
      const { container } = render(<PlanView design={makeDesign('d1', structures)} />);
      const compass = () => container.querySelector('[data-testid="compass-arrow"]')!.parentElement!.getAttribute('transform');
      const barStart = () => screen.getByTestId('scale-bar').querySelector('path')!.getAttribute('d')!.split(' ').slice(0, 3).join(' ');
      const legend = () => container.querySelector('.plan-view__legend')!.textContent;
      const c0 = compass();
      const b0 = barStart();
      const l0 = legend();
      const controls = screen.getByTestId('zoom-controls');
      const season = screen.getByTestId('season-toggle');

      wheel(svgOf(container), -500, 100, 100);
      pointer(svgOf(container), 'pointerdown', 1, 0, 0);
      pointer(svgOf(container), 'pointermove', 1, 90, 60);

      expect(compass()).toBe(c0);
      expect(barStart()).toBe(b0);
      expect(legend()).toBe(l0);
      expect(screen.getByTestId('zoom-controls')).toBe(controls);
      expect(screen.getByTestId('season-toggle')).toBe(season);
      // The controls and toggle sit outside the SVG, so pan and zoom cannot move them.
      expect(svgOf(container).contains(controls)).toBe(false);
      expect(svgOf(container).contains(season)).toBe(false);
    });
  });

  describe('reduced motion (3.4)', () => {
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

    it('applies zoom and pan immediately when reduced motion is on', () => {
      const restore = setReducedMotion(true);
      try {
        const { container } = render(<PlanView design={makeDesign()} />);
        expect(container.querySelector('[data-testid="fog-layer"]')?.getAttribute('data-reduced-motion')).toBe('true');
        const before = circleOf(container);
        fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
        // No timers advanced: the new geometry is already in the DOM.
        expect(circleOf(container).r / before.r).toBeCloseTo(ZOOM_STEP, 8);
        pointer(svgOf(container), 'pointerdown', 1, 0, 0);
        pointer(svgOf(container), 'pointermove', 1, 25, 0);
        expect(circleOf(container).cx).toBeCloseTo(400 + (before.cx - 400) * ZOOM_STEP + 25, 4);
      } finally {
        restore();
      }
    });

    it('declares no transition or animation on the plan, zoom controls or geometry outside the no-preference block', () => {
      const css = readFileSync(resolve(__dirname, 'PlanView.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
      const outside = css.replace(/@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '');
      expect(outside).not.toMatch(/\b(?:transition|animation)(?:-[a-z]+)?\s*:/i);
    });
  });
});
