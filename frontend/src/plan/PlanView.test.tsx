import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PlanView } from './PlanView';
import type { Design } from '../api/types';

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

describe('PlanView', () => {
  beforeEach(() => {
    // jsdom reports a 0x0 box; give the panel a real size so the transform succeeds.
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

  it('renders the lot boundary and a bed with its name', () => {
    const design = makeDesign({
      beds: [
        {
          id: 'b1',
          name: 'Herb Bed',
          surface: 'mulch',
          polygon: [
            [2, 2],
            [6, 2],
            [6, 5],
          ],
        },
      ],
    });
    const { container } = render(<PlanView design={design} />);

    expect(screen.getByRole('img').getAttribute('aria-label')).toContain('Back Yard');
    expect(container.querySelector('.plan-view__lot')).not.toBeNull();
    expect(screen.getAllByTestId('bed')).toHaveLength(1);
    expect(container.querySelector('.plan-view__bed--mulch')).not.toBeNull();
    expect(screen.getByText('Herb Bed')).toBeTruthy();
  });

  it('skips a bed with fewer than 3 points', () => {
    const design = makeDesign({
      beds: [
        { id: 'bad', name: 'Broken Bed', surface: 'gravel', polygon: [[1, 1], [2, 2]] },
        {
          id: 'ok',
          name: 'Good Bed',
          surface: 'gravel',
          polygon: [
            [1, 1],
            [3, 1],
            [3, 3],
          ],
        },
      ],
    });
    render(<PlanView design={design} />);

    expect(screen.getAllByTestId('bed')).toHaveLength(1);
    expect(screen.queryByText('Broken Bed')).toBeNull();
    expect(screen.getByText('Good Bed')).toBeTruthy();
  });

  it('shows the scale bar label', () => {
    render(<PlanView design={makeDesign()} />);

    const bar = screen.getByTestId('scale-bar');
    expect(bar.textContent).toMatch(/^\d+ m$/);
  });

  it('shows the placeholder when no design is loaded', () => {
    const { container } = render(<PlanView design={null} />);

    expect(screen.getByRole('status').textContent).toBe('Choose or create a design to see its plan.');
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Plan view: no design loaded');
    expect(container.querySelector('.plan-view__lot')).toBeNull();
    expect(screen.queryByTestId('scale-bar')).toBeNull();
  });
});
