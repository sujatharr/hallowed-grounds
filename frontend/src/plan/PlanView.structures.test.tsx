import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PlanView } from './PlanView';
import type { Bed, Design, Structure } from '../api/types';

function makeDesign(overrides: Partial<Design> = {}): Design {
  return {
    id: 'd1',
    name: 'Back Yard',
    postcode: '2000',
    northAngle: 90,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ],
    structures: [],
    beds: [],
    plantPlacements: [],
    ...overrides,
  };
}

const poly = (x: number, y: number): [number, number][] => [
  [x, y],
  [x + 2, y],
  [x + 2, y + 2],
  [x, y + 2],
];

const house: Structure = { id: 's1', name: 'Home', type: 'house', polygon: poly(1, 1) };
const path: Structure = { id: 's2', name: 'Walk', type: 'path', polygon: poly(4, 1) };
const fence: Structure = { id: 's3', name: 'Boundary Fence', type: 'fence', polygon: poly(7, 1) };
const shed: Structure = { id: 's4', name: 'Tool Shed', type: 'shed', polygon: poly(10, 1), height: 3 };
const glasshouse: Structure = { id: 's5', name: 'Glass', type: 'glasshouse', polygon: poly(13, 1) };

const plainBed: Bed = { id: 'b1', name: 'Plain Bed', surface: 'mulch', polygon: poly(1, 5) };
const protectedBed: Bed = {
  id: 'b2',
  name: 'Safe Bed',
  surface: 'gravel',
  polygon: poly(5, 5),
  enclosureId: 's5',
};

function legendLabels(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('.plan-view__legend-item')).map(
    (el) => el.textContent ?? '',
  );
}

describe('PlanView structures', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800,
      height: 600,
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      right: 800,
      bottom: 600,
      toJSON: () => ({}),
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders one structure element per structure with a distinct style group per type group', () => {
    const design = makeDesign({ structures: [house, path, fence, shed, glasshouse] });
    render(<PlanView design={design} />);

    const els = screen.getAllByTestId('structure');
    expect(els).toHaveLength(5);
    const groups = els.map((el) => el.getAttribute('data-style-group'));
    expect(new Set(groups).size).toBe(5);
    expect([...groups].sort()).toEqual(['enclosure', 'fence', 'house', 'labelled', 'path']);
  });

  it('shows a protected marker only for beds with an enclosureId', () => {
    const { rerender } = render(
      <PlanView design={makeDesign({ structures: [glasshouse], beds: [plainBed] })} />,
    );
    expect(screen.queryAllByTestId('protected-marker')).toHaveLength(0);

    rerender(
      <PlanView design={makeDesign({ structures: [glasshouse], beds: [plainBed, protectedBed] })} />,
    );
    expect(screen.getAllByTestId('protected-marker')).toHaveLength(1);
  });

  it('lists only present styles in the legend, and Protected only when applicable', () => {
    const { container, rerender } = render(
      <PlanView design={makeDesign({ structures: [house, fence] })} />,
    );
    expect(legendLabels(container)).toEqual(['house', 'fence']);

    rerender(
      <PlanView
        design={makeDesign({ structures: [house, fence, glasshouse], beds: [protectedBed] })}
      />,
    );
    expect(legendLabels(container)).toEqual(['house', 'fence', 'glasshouse', 'Protected by an enclosure']);
  });

  it('omits the legend when there are no structures and no protected beds', () => {
    const { container } = render(<PlanView design={makeDesign({ beds: [plainBed] })} />);
    expect(container.querySelector('.plan-view__legend')).toBeNull();
  });

  it('draws enclosures after beds in document order', () => {
    const { container } = render(
      <PlanView
        design={makeDesign({ structures: [glasshouse, house], beds: [plainBed, protectedBed] })}
      />,
    );
    const nodes = Array.from(
      container.querySelectorAll('[data-testid="bed"], [data-testid="structure"]'),
    );
    const lastBed = Math.max(
      ...nodes.map((n, i) => (n.getAttribute('data-testid') === 'bed' ? i : -1)),
    );
    const enclosureIdx = nodes.findIndex((n) => n.getAttribute('data-style-group') === 'enclosure');
    expect(enclosureIdx).toBeGreaterThan(lastBed);
  });

  it('shows tooltip text for explicit height, default height and a fence', () => {
    const design = makeDesign({ structures: [shed, house, fence] });
    render(<PlanView design={design} />);

    expect(screen.getByText('Tool Shed (shed), height 3 m')).toBeTruthy();
    expect(screen.getByText('Home (house), height 5 m')).toBeTruthy();
    expect(screen.getByText('Boundary Fence (fence), height 1.8 m')).toBeTruthy();
  });
});
