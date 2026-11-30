import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from '@testing-library/react';
import type { Design } from '../api/types';

// Feature: designer-polish. **Validates: Requirements 8.1, 8.3, 8.6, 8.7**

vi.mock('../api/client', () => ({ getSunMap: vi.fn() }));

import { PlanView } from './PlanView';

const design = {
  id: 'd1',
  name: 'Yard',
  postcode: '4000',
  northAngle: 90,
  lotBoundary: [
    [0, 0],
    [20, 0],
    [20, 32],
    [0, 32],
  ],
  structures: [],
  beds: [],
  plantPlacements: [],
  areas: [
    { id: 'a1', name: 'front_yard', x: 0, y: 0, width: 20, depth: 5.3 },
    { id: 'a2', name: 'side_south', x: 0, y: 10.6, width: 6.5, depth: 21.4 },
    { id: 'a3', name: 'backyard_west', x: 6.5, y: 29.4, width: 13.5, depth: 2.6 },
  ],
} as unknown as Design;

describe('PlanView Area labels', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 600, height: 800, x: 0, y: 0, top: 0, left: 0, right: 600, bottom: 800, toJSON: () => ({}),
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('shows display names and never the stored names', () => {
    const { container } = render(<PlanView design={design} />);
    const labels = Array.from(container.querySelectorAll('[data-testid="area-label"]')).map((el) => el.getAttribute('aria-label'));
    expect(labels).toEqual(['Front yard', 'Side (south)', 'Backyard (west)']);
    const text = container.querySelector('[data-testid="area-labels"]')!.textContent ?? '';
    expect(text).toContain('Front yard');
    expect(text).toContain('Side (south)');
    expect(text).toContain('Backyard (west)');
    expect(text).not.toContain('front_yard');
    expect(text).not.toContain('side_south');
    expect(text).not.toContain('backyard_west');
  });

  it('names the areas by display name for assistive technology too', () => {
    const { container } = render(<PlanView design={design} />);
    const names = Array.from(container.querySelectorAll('[data-testid="area"]')).map((el) => el.getAttribute('aria-label'));
    expect(names).toEqual(['Front yard', 'Side (south)', 'Backyard (west)']);
  });

  it('keeps every label inside the lot, even for an area at the right edge', () => {
    const { container } = render(<PlanView design={design} />);
    const lot = container.querySelector('.plan-view__lot')!;
    const points = (lot.getAttribute('points') ?? '').split(' ').map((p) => p.split(',').map(Number));
    const right = Math.max(...points.map((p) => p[0]!));
    const left = Math.min(...points.map((p) => p[0]!));
    for (const el of Array.from(container.querySelectorAll('[data-testid="area-label"]'))) {
      const x = Number(el.getAttribute('x'));
      const chars = (el.getAttribute('aria-label') ?? '').length;
      expect(x).toBeGreaterThanOrEqual(left - 1e-6);
      expect(x + chars * 7).toBeLessThanOrEqual(right + 1e-6);
    }
  });

  it('does not change the stored area names in the design it was given', () => {
    const before = JSON.stringify(design);
    render(<PlanView design={design} />);
    expect(JSON.stringify(design)).toBe(before);
  });
});
