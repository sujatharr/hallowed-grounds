import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Design, SunMap } from '../api/types';

// Validates: Requirements 2.7, 2.8, 2.9, 2.10, 9.10
// Contract for task 18.2: `getSunMap(designId, season, cell?)` in api/client.ts fetches
// `/api/designs/:id/sun-map?season=...` and returns a SunMap.

vi.mock('../api/client', () => ({
  getSunMap: vi.fn(),
}));

import { getSunMap } from '../api/client';
import { PlanView } from './PlanView';

const getSunMapMock = vi.mocked(getSunMap);

const design = {
  id: 'd1',
  name: 'Yard',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: [
    [0, 0],
    [20, 0],
    [20, 15],
    [0, 15],
  ],
  structures: [],
  beds: [],
  plantPlacements: [],
} as unknown as Design;

const sunMap: SunMap = {
  cellSize: 1,
  cells: [
    { x: 1.5, y: 1.5, hours: 2 },
    { x: 2.5, y: 1.5, hours: 5 },
    { x: 3.5, y: 1.5, hours: 9 },
  ],
  areas: [],
};

const pill = () => screen.getByRole('button', { name: 'Sun map' });

describe('PlanView Sun map pill and overlay', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    getSunMapMock.mockResolvedValue(sunMap);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  it('has a Sun map pill that is off by default, with no fetch, overlay or legend entry', () => {
    const { container } = render(<PlanView design={design} />);
    expect(pill().getAttribute('aria-pressed')).toBe('false');
    expect(getSunMapMock).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="sun-map-layer"]')).toBeNull();
    expect(screen.queryByTestId('legend-sun-map')).toBeNull();
  });

  it('fetches with the current season and draws one rect per cell while on', async () => {
    const { container } = render(<PlanView design={design} />);
    fireEvent.click(pill());
    expect(pill().getAttribute('aria-pressed')).toBe('true');
    await waitFor(() => expect(container.querySelectorAll('[data-testid="sun-map-cell"]')).toHaveLength(3));
    expect(getSunMapMock).toHaveBeenCalledTimes(1);
    expect(getSunMapMock.mock.calls[0][0]).toBe('d1');
    expect(getSunMapMock.mock.calls[0][1]).toBe('summer');
    const layer = container.querySelector('[data-testid="sun-map-layer"]')!;
    expect(layer.getAttribute('pointer-events')).toBe('none');
  });

  it('uses the Summer/Winter toggle to choose the season', async () => {
    const { container } = render(<PlanView design={design} />);
    fireEvent.click(screen.getByRole('button', { name: 'Winter' }));
    fireEvent.click(pill());
    await waitFor(() => expect(getSunMapMock).toHaveBeenCalled());
    expect(getSunMapMock.mock.calls[getSunMapMock.mock.calls.length - 1][1]).toBe('winter');

    fireEvent.click(screen.getByRole('button', { name: 'Summer' }));
    await waitFor(() => expect(getSunMapMock.mock.calls[getSunMapMock.mock.calls.length - 1][1]).toBe('summer'));
    await waitFor(() => expect(container.querySelectorAll('[data-testid="sun-map-cell"]')).toHaveLength(3));
  });

  it('colours cells with theme tokens only (no literal colours)', async () => {
    const { container } = render(<PlanView design={design} />);
    fireEvent.click(pill());
    await waitFor(() => expect(container.querySelectorAll('[data-testid="sun-map-cell"]')).toHaveLength(3));
    for (const rect of Array.from(container.querySelectorAll('[data-testid="sun-map-cell"]'))) {
      const colour = `${rect.getAttribute('fill') ?? ''} ${rect.getAttribute('style') ?? ''}`;
      expect(colour).toMatch(/var\(--color-sun-/);
      expect(colour).not.toMatch(/#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
    }
  });

  it('shows a legend entry for the colour scale while on, and removes overlay and entry when off', async () => {
    const { container } = render(<PlanView design={design} />);
    fireEvent.click(pill());
    await waitFor(() => expect(screen.getByTestId('legend-sun-map')).toBeTruthy());
    expect(screen.getByTestId('legend-sun-map').textContent).toMatch(/sun hours/i);

    fireEvent.click(pill());
    expect(pill().getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-testid="sun-map-layer"]')).toBeNull();
    expect(screen.queryByTestId('legend-sun-map')).toBeNull();
  });
});
