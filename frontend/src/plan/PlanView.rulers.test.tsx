import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { PlanView } from './PlanView';
import type { CheckResult, Design } from '../api/types';

// Validates: Requirements 15.1, 15.2, 15.8, 15.10, 15.11, 15.13, 15.15, 15.16, 15.18

// Panel 800 x 600, margin 24 (the fallback), lot 20 x 10 m: scale 37.6 px/m, lot left x = 24, lot bottom y = 488.
const SCALE = 37.6;
const LOT_LEFT = 24;
const LOT_BOTTOM = 488;

const DESIGN = {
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
  beds: [
    {
      id: 'b1',
      name: 'Herb Bed',
      surface: 'mulch',
      polygon: [
        [1, 1],
        [8, 1],
        [8, 8],
        [1, 8],
      ],
    },
  ],
  plantPlacements: [{ id: 'p1', plantId: 'lav', bedId: 'b1', position: [3, 3], spread: 1.5 }],
} as unknown as Design;

const CHECK = {
  beds: [],
  warnings: [],
  unknownPlantIds: [],
  plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
  location: {},
} as unknown as CheckResult;

function svgOf(container: HTMLElement): SVGSVGElement {
  return container.querySelector('svg.plan-view__svg') as SVGSVGElement;
}

function tick(testId: 'ruler-top' | 'ruler-left', value: number): Element {
  const g = screen.getByTestId(testId).querySelector(`[data-value="${value}"]`);
  expect(g).not.toBeNull();
  return g!;
}

// The grid starts off; press Grid to turn it on.
function pressGrid(): void {
  fireEvent.click(screen.getByTestId('grid-toggle'));
}

function gridLinePositions(): string[] {
  return Array.from(screen.getByTestId('grid').querySelectorAll('line')).map((l) =>
    ['x1', 'y1', 'x2', 'y2'].map((a) => Number(l.getAttribute(a)).toFixed(3)).join(','),
  );
}

describe('PlanView rulers and grid', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  describe('rulers (15.1, 15.2)', () => {
    it('draws a top ruler and a left ruler, marked decorative', () => {
      render(<PlanView design={DESIGN} />);
      expect(screen.getByTestId('ruler-top')).toBeTruthy();
      expect(screen.getByTestId('ruler-left')).toBeTruthy();
      expect(screen.getByTestId('rulers').getAttribute('aria-hidden')).toBe('true');
    });

    it('starts the left ruler at 0 m at the bottom of the lot and increases upward', () => {
      render(<PlanView design={DESIGN} />);
      const y0 = Number(tick('ruler-left', 0).querySelector('line')!.getAttribute('y1'));
      const y5 = Number(tick('ruler-left', 5).querySelector('line')!.getAttribute('y1'));
      const y10 = Number(tick('ruler-left', 10).querySelector('line')!.getAttribute('y1'));
      expect(y0).toBeCloseTo(LOT_BOTTOM, 4);
      expect(y5).toBeCloseTo(LOT_BOTTOM - 5 * SCALE, 4);
      expect(y10).toBeLessThan(y5);
      expect(tick('ruler-left', 0).textContent).toBe('0 m');
    });

    it('starts the top ruler at 0 m at the left edge of the lot and increases to the right', () => {
      render(<PlanView design={DESIGN} />);
      const x0 = Number(tick('ruler-top', 0).querySelector('line')!.getAttribute('x1'));
      const x5 = Number(tick('ruler-top', 5).querySelector('line')!.getAttribute('x1'));
      const x20 = Number(tick('ruler-top', 20).querySelector('line')!.getAttribute('x1'));
      expect(x0).toBeCloseTo(LOT_LEFT, 4);
      expect(x5).toBeCloseTo(LOT_LEFT + 5 * SCALE, 4);
      expect(x20).toBeGreaterThan(x5);
      expect(tick('ruler-top', 5).textContent).toBe('5 m');
    });
  });

  describe('layer order', () => {
    it('draws the grid before the plants and the label layer after both, holding every label', () => {
      const design = {
        ...DESIGN,
        structures: [
          {
            id: 's1',
            name: 'Big Shed',
            type: 'shed',
            polygon: [
              [12, 1],
              [18, 1],
              [18, 8],
              [12, 8],
            ],
          },
        ],
      } as unknown as Design;
      render(<PlanView design={design} checkResult={CHECK} />);
      pressGrid();
      const follows = (a: Element, b: Element) =>
        Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      const grid = screen.getByTestId('grid');
      const plant = screen.getByTestId('plant');
      const layer = screen.getByTestId('label-layer');
      expect(follows(grid, plant)).toBe(true);
      expect(follows(grid, layer)).toBe(true);
      expect(follows(plant, layer)).toBe(true);
      expect(layer.getAttribute('pointer-events')).toBe('none');
      expect(layer.contains(screen.getByTestId('bed-labels'))).toBe(true);
      expect(layer.querySelector('.plan-view__bed-name')).not.toBeNull();
      expect(layer.querySelector('.plan-view__structure-name')).not.toBeNull();
      expect(layer.contains(screen.getByTestId('rulers'))).toBe(true);
      expect(layer.querySelector('.plan-view__ruler-label')).not.toBeNull();
      // No label is left inside a bed, structure or plant group.
      expect(document.querySelector('[data-testid="structure"] text')).toBeNull();
      expect(document.querySelector('[data-testid="bed"] text')).toBeNull();
    });
  });

  describe('grid (15.8, 15.10, 15.11, 15.15, 15.16, 15.18)', () => {
    it('is off by default, and shows whole-metre lines with aria-pressed true once turned on', () => {
      render(<PlanView design={DESIGN} />);
      expect(screen.getByTestId('grid-toggle').getAttribute('aria-pressed')).toBe('false');
      expect(screen.queryByTestId('grid')).toBeNull();
      pressGrid();
      expect(screen.getByTestId('grid-toggle').getAttribute('aria-pressed')).toBe('true');
      // 21 vertical lines (0..20 m) plus 11 horizontal lines (0..10 m).
      expect(screen.getByTestId('grid').querySelectorAll('line')).toHaveLength(32);
    });

    it('has an accessible name and is a native button', () => {
      render(<PlanView design={DESIGN} />);
      const toggle = screen.getByRole('button', { name: /grid/i });
      expect(toggle.tagName).toBe('BUTTON');
      expect(toggle.getAttribute('type')).toBe('button');
    });

    it('shows the grid when toggled on, hides it when toggled off, and keeps the rulers', () => {
      render(<PlanView design={DESIGN} />);
      const toggle = screen.getByTestId('grid-toggle');
      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByTestId('grid')).toBeTruthy();
      fireEvent.click(toggle);
      expect(toggle.getAttribute('aria-pressed')).toBe('false');
      expect(screen.queryByTestId('grid')).toBeNull();
      expect(screen.getByTestId('rulers')).toBeTruthy();
    });

    it('is aria-hidden and takes no pointer events', () => {
      render(<PlanView design={DESIGN} />);
      pressGrid();
      const grid = screen.getByTestId('grid');
      expect(grid.getAttribute('aria-hidden')).toBe('true');
      expect(grid.getAttribute('pointer-events')).toBe('none');
    });

    it('is drawn below the plants and the rulers do not take pointer events', () => {
      const { container } = render(<PlanView design={DESIGN} checkResult={CHECK} />);
      pressGrid();
      const grid = screen.getByTestId('grid');
      const plant = screen.getByTestId('plant');
      expect(grid.compareDocumentPosition(plant) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(container.querySelectorAll('[data-testid="grid"] [data-testid="plant"]')).toHaveLength(0);
      expect(screen.getByTestId('rulers').getAttribute('pointer-events')).toBe('none');
    });

    it('does not take clicks from a plant on top of a grid line', () => {
      const { container } = render(<PlanView design={DESIGN} checkResult={CHECK} />);
      // Plant at (3, 3) sits exactly on a grid crossing.
      fireEvent.click(svgOf(container), { clientX: LOT_LEFT + SCALE * 3, clientY: LOT_BOTTOM - SCALE * 3 });
      expect(screen.getByTestId('plant').getAttribute('aria-pressed')).toBe('true');
      expect(screen.getByTestId('selection-panel').textContent).toContain('Lavender');
    });

    it('redraws from the new transform after a zoom', () => {
      const { container } = render(<PlanView design={DESIGN} />);
      pressGrid();
      const before = gridLinePositions();
      act(() => {
        fireEvent.wheel(svgOf(container), { deltaY: -100, clientX: 200, clientY: 150 });
      });
      const after = gridLinePositions();
      expect(after).not.toEqual(before);
      // The 0 m ruler tick and the first vertical grid line stay together.
      const x0 = Number(tick('ruler-top', 0).querySelector('line')!.getAttribute('x1'));
      const firstGridX = Number(screen.getByTestId('grid').querySelector('line')!.getAttribute('x1'));
      expect(firstGridX).toBeCloseTo(x0, 4);
      expect(x0).not.toBeCloseTo(LOT_LEFT, 2);
    });

    it('redraws from the new transform after a pan', () => {
      const { container } = render(<PlanView design={DESIGN} />);
      const svg = svgOf(container);
      pressGrid();
      // Zoom in first so panning is allowed, then drag.
      act(() => {
        fireEvent.wheel(svg, { deltaY: -300, clientX: 400, clientY: 300 });
      });
      const before = gridLinePositions();
      const rulerBefore = Number(tick('ruler-top', 0).querySelector('line')!.getAttribute('x1'));
      const down = (type: string, x: number, y: number) => {
        const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
        Object.defineProperty(ev, 'pointerId', { value: 1 });
        act(() => {
          svg.dispatchEvent(ev);
        });
      };
      down('pointerdown', 400, 300);
      down('pointermove', 460, 340);
      down('pointerup', 460, 340);
      expect(gridLinePositions()).not.toEqual(before);
      const rulerAfter = Number(tick('ruler-top', 0).querySelector('line')!.getAttribute('x1'));
      expect(rulerAfter).not.toBeCloseTo(rulerBefore, 2);
    });
  });
});
