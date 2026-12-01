import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PlanView } from './PlanView';
import type { Bed, Design, Structure } from '../api/types';

// Requirements 10.2, 11.5, 11.9: upright "N", shortened or hidden labels keep the full name,
// and the herb bed, its enclosure and the Protected marker show no overlapping labels.
// The 800 x 600 panel and a 20 x 10 m lot give 37.6 px per metre.

function rect(x: number, y: number, w: number, h: number): [number, number][] {
  return [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ];
}

function makeDesign(overrides: Partial<Design> = {}): Design {
  return {
    id: 'd1',
    name: 'Back Yard',
    postcode: '2000',
    northAngle: 90,
    lotBoundary: rect(0, 0, 20, 10),
    structures: [],
    beds: [],
    plantPlacements: [],
    ...overrides,
  };
}

function herbBed(polygon: [number, number][], enclosureId?: string): Bed {
  return { id: 'b1', name: 'Herb Bed', surface: 'mulch', polygon, ...(enclosureId ? { enclosureId } : {}) };
}

describe('PlanView north label', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it.each([0, 45, 90, 180, 270, 359])('keeps the "N" upright when northAngle is %i', (angle) => {
    render(<PlanView design={makeDesign({ northAngle: angle })} />);
    const n = screen.getByTestId('compass-n');
    expect(n.textContent).toBe('N');
    expect(n.getAttribute('transform')).toBeNull();
    expect(n.closest('[data-testid="compass-arrow"]')).toBeNull();
    // No ancestor up to the svg carries a rotation.
    for (let el: Element | null = n; el && el.tagName.toLowerCase() !== 'svg'; el = el.parentElement) {
      expect(el.getAttribute('transform') ?? '').not.toMatch(/rotate/);
    }
  });
});

describe('PlanView labels', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows the full bed name when it fits', () => {
    const { container } = render(<PlanView design={makeDesign({ beds: [herbBed(rect(2, 2, 3, 2))] })} />);
    const label = container.querySelector('.plan-view__bed-name')!;
    expect(label.textContent).toBe('Herb Bed');
    expect(label.getAttribute('data-label-fit')).toBe('full');
  });

  it('draws a bed label that is too wide as an outside label with the full name, a title and aria-label', () => {
    const { container } = render(<PlanView design={makeDesign({ beds: [herbBed(rect(2, 2, 1, 1))] })} />);
    const group = container.querySelector('[data-label-fit="outside"]')!;
    expect(group).not.toBeNull();
    const text = group.querySelector('text')!;
    expect(text.textContent).toBe('Herb Bed');
    expect(text.textContent).not.toContain('…');
    expect(text.getAttribute('aria-label')).toBe('Herb Bed');
    expect(group.querySelector('title')!.textContent).toBe('Herb Bed');
    // Placed just above the shape's top-left corner, so it touches the shape and needs no leader line.
    expect(group.querySelector('.plan-view__leader-line')).toBeNull();
  });

  it('draws a very narrow bed label outside with the full name, a title and aria-label', () => {
    const { container } = render(<PlanView design={makeDesign({ beds: [herbBed(rect(2, 2, 0.1, 1))] })} />);
    const group = container.querySelector('[data-label-fit="outside"]')!;
    expect(group).not.toBeNull();
    expect(container.querySelector('.plan-view__bed-name')!.textContent).toBe('Herb Bed');
    expect(group.querySelector('text')!.getAttribute('aria-label')).toBe('Herb Bed');
    expect(group.querySelector('title')!.textContent).toBe('Herb Bed');
  });

  it('draws a leader line when only the above-centre spot fits in the panel', () => {
    // A 70-character name is 490 px wide at 7 px per character. The 1 m bed sits near the panel's middle,
    // so above its corner runs off the right edge and left of it runs off the left edge.
    const name = 'A'.repeat(70);
    const bed: Bed = { id: 'b1', name, surface: 'mulch', polygon: rect(10, 5, 1, 1) };
    const { container } = render(<PlanView design={makeDesign({ beds: [bed] })} />);
    const group = container.querySelector('[data-label-fit="outside"]')!;
    expect(group).not.toBeNull();
    expect(group.querySelector('text')!.textContent).toBe(name);
    expect(group.querySelector('.plan-view__leader-line')).not.toBeNull();
  });

  it('renders a bed name containing a script tag as text, not as an element', () => {
    const name = '<script>alert(1)</script>';
    const bed: Bed = { id: 'b1', name, surface: 'mulch', polygon: rect(2, 2, 3, 2) };
    const { container } = render(<PlanView design={makeDesign({ beds: [bed] })} />);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('.plan-view__bed-name')!.textContent).toBe(name);
  });

  it('shows no overlapping labels for the herb bed, its enclosure and the Protected marker', () => {
    const enclosure: Structure = {
      id: 's1',
      name: 'Herb Enclosure',
      type: 'netted_enclosure',
      polygon: rect(1, 1, 4, 4),
    };
    const { container } = render(
      <PlanView design={makeDesign({ structures: [enclosure], beds: [herbBed(rect(2, 2, 2, 2), 's1')] })} />,
    );
    // Requirement 16.18 (landscape-elements): the enclosure name is not drawn inside the bed it covers.
    // It moved to the enclosure's hover tooltip, so only the bed label is drawn and nothing can collide with it.
    expect(screen.queryByText('Herb Enclosure')).toBeNull();
    expect(screen.getByText('Herb Enclosure (netted_enclosure), height 2 m')).toBeTruthy();
    expect(container.querySelector('.plan-view__bed-name')).not.toBeNull();
    expect(container.querySelector('[data-label-fit="hidden"]')).toBeNull();
    const visible = container.querySelectorAll('.plan-view__bed-name, .plan-view__structure-name');
    expect(visible).toHaveLength(1);
    expect(screen.getAllByTestId('protected-marker')).toHaveLength(1);
  });
});
