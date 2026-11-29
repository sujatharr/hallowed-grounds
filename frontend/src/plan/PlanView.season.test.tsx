import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { PlanView } from './PlanView';
import type { CheckResult, Design } from '../api/types';

// Validates: Requirements 9.1, 9.3, 9.4, 9.5, 9.6, 9.7, 9.8, 9.10, 8.11

const SQUARE = (x: number, y: number, s: number): [number, number][] => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

function makeDesign(id = 'd1'): Design {
  return {
    id,
    name: 'Yard',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 15],
      [0, 15],
    ],
    structures: [{ id: 's1', name: 'Shed', type: 'shed', polygon: SQUARE(12, 8, 2) }],
    beds: [{ id: 'b1', name: 'Bed', surface: 'mulch', polygon: SQUARE(1, 1, 7) }],
    plantPlacements: [{ id: 'p1', plantId: 'lav', bedId: 'b1', position: [3, 3], spread: 1 }],
  } as unknown as Design;
}

function makeCheck(withShadows: boolean): CheckResult {
  return {
    beds: [],
    warnings: [{ plantId: 'lav', kind: 'crowding', message: 'm', placementId: 'p1', bedId: 'b1' }],
    unknownPlantIds: [],
    plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
    location: {},
    ...(withShadows
      ? {
          winterShadows: [
            { structureId: 's1', polygon: SQUARE(12, 10, 3) },
            { structureId: 's2', polygon: [] },
          ],
        }
      : {}),
  } as unknown as CheckResult;
}

const winterButton = () => screen.getByRole('button', { name: 'Winter' });
const summerButton = () => screen.getByRole('button', { name: 'Summer' });

describe('PlanView Season_Toggle and Shadow_Layer', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('starts on Summer with no Shadow_Layer and no shadow legend row', () => {
    const { container } = render(<PlanView design={makeDesign()} checkResult={makeCheck(true)} />);
    expect(summerButton().getAttribute('aria-pressed')).toBe('true');
    expect(winterButton().getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('[data-testid="shadow-layer"]')).toBeNull();
    expect(screen.queryByText('21 June, around midday')).toBeNull();
  });

  it('draws one polygon per non-empty shadow in Winter and removes them again in Summer', () => {
    const { container } = render(<PlanView design={makeDesign()} checkResult={makeCheck(true)} />);
    fireEvent.click(winterButton());
    const layer = container.querySelector('[data-testid="shadow-layer"]')!;
    expect(layer).not.toBeNull();
    const polygons = layer.querySelectorAll('polygon.plan-view__shadow');
    expect(polygons).toHaveLength(1);
    expect(polygons[0].getAttribute('data-structure-id')).toBe('s1');
    expect(polygons[0].getAttribute('points')!.split(' ')).toHaveLength(4);
    expect(winterButton().getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(summerButton());
    expect(container.querySelector('[data-testid="shadow-layer"]')).toBeNull();
  });

  it('puts the Shadow_Layer above the lot and beds and below labels, structures, plants and marks', () => {
    const { container } = render(<PlanView design={makeDesign()} checkResult={makeCheck(true)} />);
    fireEvent.click(winterButton());
    const layer = container.querySelector('[data-testid="shadow-layer"]')!;
    const follows = (a: Element, b: Element) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(follows(container.querySelector('.plan-view__lot')!, layer)).toBe(true);
    expect(follows(container.querySelector('[data-testid="bed"]')!, layer)).toBe(true);
    expect(follows(layer, container.querySelector('[data-testid="bed-labels"]')!)).toBe(true);
    expect(follows(layer, container.querySelector('[data-testid="structure"]')!)).toBe(true);
    expect(follows(layer, container.querySelector('[data-testid="plant"]')!)).toBe(true);
    expect(follows(layer, container.querySelector('[data-testid="plant-warning"]')!)).toBe(true);
  });

  it('ignores pointer events on the Shadow_Layer', () => {
    const { container } = render(<PlanView design={makeDesign()} checkResult={makeCheck(true)} />);
    fireEvent.click(winterButton());
    const layer = container.querySelector('[data-testid="shadow-layer"]')!;
    expect(layer.getAttribute('pointer-events')).toBe('none');
    expect(layer.classList.contains('plan-view__shadow-layer')).toBe(true);
  });

  it('uses native buttons so the toggle works with Enter and Space, and exposes aria-pressed', () => {
    render(<PlanView design={makeDesign()} checkResult={makeCheck(true)} />);
    for (const b of [summerButton(), winterButton()]) {
      expect(b.tagName).toBe('BUTTON');
      expect(b.getAttribute('type')).toBe('button');
      expect(b.hasAttribute('disabled')).toBe(false);
      expect(b.getAttribute('tabindex')).not.toBe('-1');
    }
    winterButton().focus();
    expect(document.activeElement).toBe(winterButton());
    expect(screen.getByRole('group', { name: 'Season' })).toBeTruthy();
  });

  it('shows the Legend row "21 June, around midday" in Winter only', () => {
    render(<PlanView design={makeDesign()} checkResult={makeCheck(true)} />);
    expect(screen.queryByText('21 June, around midday')).toBeNull();
    fireEvent.click(winterButton());
    expect(screen.getByText('21 June, around midday')).toBeTruthy();
    fireEvent.click(summerButton());
    expect(screen.queryByText('21 June, around midday')).toBeNull();
  });

  it('shows a plain unavailable message and no layer or legend row in Winter when winterShadows is missing', () => {
    const { container } = render(<PlanView design={makeDesign()} checkResult={makeCheck(false)} />);
    expect(screen.queryByText(/unavailable/i)).toBeNull();
    fireEvent.click(winterButton());
    expect(screen.getByRole('status').textContent).toMatch(/winter shadows are unavailable/i);
    expect(container.querySelector('[data-testid="shadow-layer"]')).toBeNull();
    expect(screen.queryByText('21 June, around midday')).toBeNull();
  });

  it('resets to Summer when the design changes to a different design', () => {
    const check = makeCheck(true);
    const { rerender, container } = render(<PlanView design={makeDesign('d1')} checkResult={check} />);
    fireEvent.click(winterButton());
    expect(winterButton().getAttribute('aria-pressed')).toBe('true');

    rerender(<PlanView design={makeDesign('d2')} checkResult={check} />);
    expect(summerButton().getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('[data-testid="shadow-layer"]')).toBeNull();
  });

  it('keeps Winter when the same design is re-rendered with a new check result', () => {
    const { rerender } = render(<PlanView design={makeDesign('d1')} checkResult={makeCheck(true)} />);
    fireEvent.click(winterButton());
    rerender(<PlanView design={makeDesign('d1')} checkResult={makeCheck(true)} />);
    expect(winterButton().getAttribute('aria-pressed')).toBe('true');
  });
});
