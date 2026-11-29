import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { PlanView } from './PlanView';
import type { CheckResult, Design } from '../api/types';

// Validates: Requirements 18.1, 18.2, 18.3, 18.7, 18.8, 18.10, 18.11, 18.13

// Panel 800 x 600, margin 24 (the fallback), lot 20 x 10 m: base scale 37.6 px/m, lot top at y = 112.
// The svg's own rect is all zeros in jsdom, so clientX/clientY are panel pixels.
const SCALE = 37.6;
function at(x: number, y: number): { clientX: number; clientY: number } {
  return { clientX: 24 + SCALE * x, clientY: 112 + SCALE * (10 - y) };
}

function makeDesign(id = 'd1', withPlant = true): Design {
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
    structures: [
      {
        id: 's1',
        name: 'Old House',
        type: 'house',
        polygon: [
          [12, 2],
          [16, 2],
          [16, 6],
          [12, 6],
        ],
      },
    ],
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
    plantPlacements: withPlant
      ? [{ id: 'p1', plantId: 'lav', bedId: 'b1', position: [3, 3], spread: 1.5 }]
      : [],
  } as unknown as Design;
}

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

function click(container: HTMLElement, x: number, y: number) {
  fireEvent.click(svgOf(container), at(x, y));
}

function pointer(el: Element, type: string, id: number, x: number, y: number) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(ev, 'pointerId', { value: id });
  act(() => {
    el.dispatchEvent(ev);
  });
}

describe('PlanView selection', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('shows no panel or outline before anything is clicked', () => {
    render(<PlanView design={makeDesign()} />);
    expect(screen.queryByTestId('selection-panel')).toBeNull();
    expect(screen.queryByTestId('selection-outline')).toBeNull();
  });

  it('selects a plant on click: panel shows its name and spread, outline is a circle', () => {
    const { container } = render(<PlanView design={makeDesign()} checkResult={CHECK} />);
    click(container, 3, 3);
    const panel = screen.getByTestId('selection-panel');
    expect(panel.textContent).toContain('Lavender');
    expect(panel.textContent).toContain('1.5 m spread');
    const outline = screen.getByTestId('selection-outline');
    expect(outline.querySelector('circle')).not.toBeNull();
    // The outline is slightly larger than the plant circle.
    const symbolTransform = container
      .querySelector('[data-testid="plant"] .plan-view__plant-symbol')!
      .getAttribute('transform')!;
    const plantR = Number(/scale\(([-\d.e]+)\)/.exec(symbolTransform)![1]) * 0.75; // spread 1.5 m
    expect(Number(outline.querySelector('circle')!.getAttribute('r'))).toBeGreaterThan(plantR);
    expect(screen.getByTestId('plant').getAttribute('aria-pressed')).toBe('true');
  });

  it('selects a bed on click: panel shows name and rectangle size, outline is a polygon', () => {
    const { container } = render(<PlanView design={makeDesign()} />);
    click(container, 6, 6);
    const panel = screen.getByTestId('selection-panel');
    expect(panel.textContent).toContain('Herb Bed');
    expect(panel.textContent).toContain('7 × 7 m (49 m²)');
    expect(panel.textContent).not.toContain('about');
    expect(screen.getByTestId('selection-outline').querySelector('polygon')).not.toBeNull();
    expect(screen.getByTestId('bed').getAttribute('aria-pressed')).toBe('true');
  });

  it('selects a structure on click', () => {
    const { container } = render(<PlanView design={makeDesign()} />);
    click(container, 14, 4);
    const panel = screen.getByTestId('selection-panel');
    expect(panel.textContent).toContain('Old House');
    expect(panel.textContent).toContain('4 × 4 m (16 m²)');
    expect(screen.getByTestId('structure').getAttribute('aria-pressed')).toBe('true');
  });

  it('prefers the plant over the bed where they overlap', () => {
    const { container } = render(<PlanView design={makeDesign()} checkResult={CHECK} />);
    click(container, 3, 3);
    expect(screen.getByTestId('selection-panel').textContent).toContain('Lavender');
    expect(screen.getByTestId('selection-panel').textContent).not.toContain('Herb Bed');
  });

  it('moves the Selection to another item on a second click', () => {
    const { container } = render(<PlanView design={makeDesign()} />);
    click(container, 6, 6);
    click(container, 14, 4);
    expect(screen.getByTestId('selection-panel').textContent).toContain('Old House');
    expect(screen.getAllByTestId('selection-outline')).toHaveLength(1);
    expect(screen.getByTestId('bed').getAttribute('aria-pressed')).toBe('false');
  });

  it('clears the Selection on a click in an empty part of the plan', () => {
    const { container } = render(<PlanView design={makeDesign()} />);
    click(container, 6, 6);
    expect(screen.getByTestId('selection-panel')).toBeTruthy();
    click(container, 18, 9);
    expect(screen.queryByTestId('selection-panel')).toBeNull();
    expect(screen.queryByTestId('selection-outline')).toBeNull();
  });

  it('clears the Selection on Escape', () => {
    const { container } = render(<PlanView design={makeDesign()} />);
    click(container, 14, 4);
    expect(screen.getByTestId('selection-panel')).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('selection-panel')).toBeNull();
    expect(screen.queryByTestId('selection-outline')).toBeNull();
  });

  it('keeps the Selection on other keys', () => {
    const { container } = render(<PlanView design={makeDesign()} />);
    click(container, 14, 4);
    fireEvent.keyDown(window, { key: 'a' });
    expect(screen.getByTestId('selection-panel')).toBeTruthy();
  });

  describe('keyboard', () => {
    it('makes every item focusable with a button role and a name', () => {
      render(<PlanView design={makeDesign()} checkResult={CHECK} />);
      for (const name of ['Lavender', 'Herb Bed', 'Old House']) {
        const el = screen.getByRole('button', { name });
        expect(el.getAttribute('tabindex')).toBe('0');
        expect(el.getAttribute('aria-pressed')).toBe('false');
      }
    });

    it('selects with Enter', () => {
      render(<PlanView design={makeDesign()} />);
      fireEvent.keyDown(screen.getByRole('button', { name: 'Herb Bed' }), { key: 'Enter' });
      expect(screen.getByTestId('selection-panel').textContent).toContain('Herb Bed');
      expect(screen.getByRole('button', { name: 'Herb Bed' }).getAttribute('aria-pressed')).toBe('true');
    });

    it('selects with Space', () => {
      render(<PlanView design={makeDesign()} checkResult={CHECK} />);
      fireEvent.keyDown(screen.getByRole('button', { name: 'Lavender' }), { key: ' ' });
      expect(screen.getByTestId('selection-panel').textContent).toContain('Lavender');
    });

    it('selects a structure with Enter', () => {
      render(<PlanView design={makeDesign()} />);
      fireEvent.keyDown(screen.getByRole('button', { name: 'Old House' }), { key: 'Enter' });
      expect(screen.getByTestId('selection-panel').textContent).toContain('Old House');
    });

    it('clears a keyboard Selection on Escape', () => {
      render(<PlanView design={makeDesign()} />);
      fireEvent.keyDown(screen.getByRole('button', { name: 'Old House' }), { key: 'Enter' });
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByTestId('selection-panel')).toBeNull();
    });
  });

  describe('clearing', () => {
    it('clears when the design changes', () => {
      const { container, rerender } = render(<PlanView design={makeDesign('d1')} />);
      click(container, 6, 6);
      expect(screen.getByTestId('selection-panel')).toBeTruthy();
      rerender(<PlanView design={makeDesign('d2')} />);
      expect(screen.queryByTestId('selection-panel')).toBeNull();
      expect(screen.queryByTestId('selection-outline')).toBeNull();
    });

    it('keeps the Selection when the same design is re-rendered and the item remains', () => {
      const { container, rerender } = render(<PlanView design={makeDesign('d1')} />);
      click(container, 6, 6);
      rerender(<PlanView design={makeDesign('d1')} />);
      expect(screen.getByTestId('selection-panel').textContent).toContain('Herb Bed');
    });

    it('clears when the selected item is removed from the design', () => {
      const { container, rerender } = render(<PlanView design={makeDesign('d1')} />);
      click(container, 3, 3);
      expect(screen.getByTestId('selection-panel')).toBeTruthy();
      rerender(<PlanView design={makeDesign('d1', false)} />);
      expect(screen.queryByTestId('selection-panel')).toBeNull();
      expect(screen.queryByTestId('selection-outline')).toBeNull();
    });

    it('clears when the design becomes null', () => {
      const { container, rerender } = render(<PlanView design={makeDesign('d1')} />);
      click(container, 6, 6);
      rerender(<PlanView design={null} />);
      expect(screen.queryByTestId('selection-panel')).toBeNull();
    });
  });

  describe('drag', () => {
    it('does not clear the Selection when a pan drag ends in a click on an empty area', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      click(container, 6, 6);
      const svg = svgOf(container);
      const start = at(18, 9);
      pointer(svg, 'pointerdown', 1, start.clientX, start.clientY);
      pointer(svg, 'pointermove', 1, start.clientX - 40, start.clientY + 10);
      pointer(svg, 'pointerup', 1, start.clientX - 40, start.clientY + 10);
      fireEvent.click(svg, { clientX: start.clientX - 40, clientY: start.clientY + 10 });
      expect(screen.getByTestId('selection-panel').textContent).toContain('Herb Bed');
    });

    it('does not change the Selection when a pan drag ends on another item', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      click(container, 6, 6);
      const svg = svgOf(container);
      const from = at(6, 6);
      const to = at(14, 4);
      pointer(svg, 'pointerdown', 1, from.clientX, from.clientY);
      pointer(svg, 'pointermove', 1, to.clientX, to.clientY);
      pointer(svg, 'pointerup', 1, to.clientX, to.clientY);
      fireEvent.click(svg, to);
      expect(screen.getByTestId('selection-panel').textContent).toContain('Herb Bed');
    });

    it('still selects on a click with a tiny pointer movement', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      const svg = svgOf(container);
      const p = at(14, 4);
      pointer(svg, 'pointerdown', 1, p.clientX, p.clientY);
      pointer(svg, 'pointermove', 1, p.clientX + 2, p.clientY);
      pointer(svg, 'pointerup', 1, p.clientX + 2, p.clientY);
      fireEvent.click(svg, p);
      expect(screen.getByTestId('selection-panel').textContent).toContain('Old House');
    });
  });
});
