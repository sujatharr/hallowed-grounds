// Bug condition exploration (plan-visuals-polish task 1). These FAIL on unfixed code.
// Validates: Requirements 1.1, 1.5, 1.8, 2.1, 2.5, 2.8
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PlanView } from './PlanView';
import type { CheckResult, Design } from '../api/types';

const BED = [
  [1, 1],
  [8, 1],
  [8, 8],
  [1, 8],
];

function makeDesign(withBed = true): Design {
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
    beds: withBed ? [{ id: 'b1', name: 'Herb Bed', surface: 'mulch', polygon: BED }] : [],
    plantPlacements: [{ id: 'p1', plantId: 'lav', bedId: 'b1', position: [5, 5], spread: 1.5 }],
  } as unknown as Design;
}

const CHECK = {
  beds: [],
  warnings: [],
  unknownPlantIds: [],
  plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula', category: 'shrub', form: 'flowering' } },
  location: {},
} as unknown as CheckResult;

const lotPoints = (container: HTMLElement) =>
  (container.querySelector('polygon.plan-view__lot') as SVGPolygonElement).getAttribute('points');

describe('PlanView polish', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('draws no grid on first render, and a grid after pressing Grid (2.8)', () => {
    render(<PlanView design={makeDesign()} checkResult={CHECK} />);
    expect(screen.queryByTestId('grid')).toBeNull();
    fireEvent.click(screen.getByTestId('grid-toggle'));
    expect(screen.getByTestId('grid')).toBeTruthy();
  });

  it('has a "Fit beds" button (2.8)', () => {
    render(<PlanView design={makeDesign()} checkResult={CHECK} />);
    expect(screen.getByRole('button', { name: /fit beds/i })).toBeTruthy();
  });

  it('Fit beds behaves as Fit when there are no beds or structures (2.8)', () => {
    const { container } = render(<PlanView design={makeDesign(false)} checkResult={CHECK} />);
    const initial = lotPoints(container);
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(lotPoints(container)).not.toBe(initial);
    fireEvent.click(screen.getByRole('button', { name: /fit beds/i }));
    expect(lotPoints(container)).toBe(initial);
  });

  it('Fit beds zooms in on the beds (2.8)', () => {
    const { container } = render(<PlanView design={makeDesign()} checkResult={CHECK} />);
    const initial = lotPoints(container);
    fireEvent.click(screen.getByRole('button', { name: /fit beds/i }));
    expect(lotPoints(container)).not.toBe(initial);
  });

  it('puts the bed label at the top-left inside corner of the bed (2.5)', () => {
    const { container } = render(<PlanView design={makeDesign()} checkResult={CHECK} />);
    const bed = container.querySelector('polygon.plan-view__bed') as SVGPolygonElement;
    const pts = (bed.getAttribute('points') ?? '').split(' ').map((s) => s.split(',').map(Number));
    const minX = Math.min(...pts.map((p) => p[0]));
    const minY = Math.min(...pts.map((p) => p[1]));
    const label = container.querySelector('.plan-view__bed-name') as SVGTextElement;
    const lx = Number(label.getAttribute('x'));
    const ly = Number(label.getAttribute('y'));
    expect(lx - minX).toBeGreaterThanOrEqual(0);
    expect(lx - minX).toBeLessThanOrEqual(20);
    expect(ly - minY).toBeGreaterThanOrEqual(0);
    expect(ly - minY).toBeLessThanOrEqual(20);
  });

  it('anchors bed label text at its start in the stylesheet (2.5)', () => {
    const css = readFileSync(resolve(__dirname, 'PlanView.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const rule = /\.plan-view__bed-name\s*\{([^}]*)\}/.exec(css);
    expect(rule).not.toBeNull();
    expect(/text-anchor\s*:\s*start/.test(rule![1])).toBe(true);
  });

  it('draws the shadow and the five symbol layers on a plant (2.1)', () => {
    const { container } = render(<PlanView design={makeDesign()} checkResult={CHECK} />);
    for (const cls of [
      'plan-view__plant-shadow',
      'plan-view__plant-symbol-outline',
      'plan-view__plant-symbol-canopy',
      'plan-view__plant-symbol-sunlit',
      'plan-view__plant-symbol-branches',
      'plan-view__plant-symbol-highlights',
    ]) {
      expect(container.querySelector(`.${cls}`), cls).not.toBeNull();
    }
    expect(container.querySelector('.plan-view__plant-symbol--flowering')).not.toBeNull();
  });
});
