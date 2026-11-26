import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PlanView } from './PlanView';
import type { Design } from '../api/types';

// Requirements 6.6, 12.8: the Compass_Arrow is rotated clockwise by northAngle
// from pointing at the top of the page.

function makeDesign(northAngle: number): Design {
  return {
    id: 'd1',
    name: 'Test yard',
    postcode: '2000',
    northAngle,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ],
    structures: [],
    beds: [],
    plantPlacements: [],
  };
}

/**
 * Direction the arrow points on the page, as a unit vector in screen
 * coordinates (x right, y down). The arrow is drawn pointing up (0, -1) and
 * the group's SVG rotate(a) turns it clockwise by a degrees.
 */
function arrowDirection(): { x: number; y: number } {
  const group = screen.getByTestId('compass-arrow');
  const match = /rotate\(\s*(-?[\d.]+)/.exec(group.getAttribute('transform') ?? '');
  expect(match).not.toBeNull();
  const rad = (parseFloat(match![1]) * Math.PI) / 180;
  // SVG rotate: x' = x cos - y sin, y' = x sin + y cos, applied to (0, -1).
  return { x: Math.sin(rad), y: -Math.cos(rad) };
}

describe('PlanView compass arrow', () => {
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

  it('points to the top of the page when northAngle is 0', () => {
    render(<PlanView design={makeDesign(0)} />);
    const dir = arrowDirection();
    expect(dir.x).toBeCloseTo(0);
    expect(dir.y).toBeCloseTo(-1);
  });

  it('points to the right of the page when northAngle is 90', () => {
    render(<PlanView design={makeDesign(90)} />);
    const dir = arrowDirection();
    expect(dir.x).toBeCloseTo(1);
    expect(dir.y).toBeCloseTo(0);
  });

  it('points down the page when northAngle is 180', () => {
    render(<PlanView design={makeDesign(180)} />);
    const dir = arrowDirection();
    expect(dir.x).toBeCloseTo(0);
    expect(dir.y).toBeCloseTo(1);
  });

  it('labels the arrow head with N', () => {
    render(<PlanView design={makeDesign(90)} />);
    expect(screen.getByTestId('compass-n').textContent).toBe('N');
  });
});
