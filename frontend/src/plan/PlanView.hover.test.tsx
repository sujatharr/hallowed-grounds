import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { PlanView } from './PlanView';
import { EFFECT_GLYPH, EFFECT_NAME } from '../plants/effectInfo';
import type { CheckResult, Design, PlantPlacement } from '../api/types';

// Validates: Requirements 6.1, 6.3, 6.4, 6.5, 6.6, 6.7, 6.8, 6.9, 6.10, 6.11, 6.12, 6.13, 6.16, 12.9

function placement(id: string, plantId: string, x: number, y: number): PlantPlacement {
  return { id, plantId, bedId: 'b1', position: [x, y], spread: 1.5 } as PlantPlacement;
}

const design: Design = {
  id: 'd1',
  name: 'Back Yard',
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
      name: 'Bed One',
      surface: 'mulch',
      polygon: [
        [1, 1],
        [8, 1],
        [8, 8],
        [1, 8],
      ],
    },
  ],
  plantPlacements: [placement('p1', 'lav', 3, 3), placement('p2', 'lav', 6, 6), placement('p3', 'mystery', 4, 7)],
} as unknown as Design;

const check = {
  beds: [],
  warnings: [{ plantId: 'lav', kind: 'scorch', message: 'Too much sun here', placementId: 'p1', bedId: 'b1' }],
  unknownPlantIds: [],
  plants: {
    lav: { commonName: 'Lavender of the Long Hills', botanicalName: 'Lavandula angustifolia' },
  },
  location: {},
} as unknown as CheckResult;

function plants() {
  return screen.getAllByTestId('plant');
}

describe('PlanView hover card', () => {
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

  it('shows no plant label and no card by default', () => {
    render(<PlanView design={design} checkResult={check} />);
    for (const g of plants()) {
      const texts = Array.from(g.querySelectorAll('text')).map((t) => t.textContent ?? '');
      for (const t of texts) {
        expect(t).not.toContain('Lavender');
        expect(t).not.toContain('lav');
        expect(t).not.toContain('mystery');
      }
    }
    expect(screen.queryByTestId('hover-card')).toBeNull();
    expect(screen.queryByText('Lavender of the Long Hills')).toBeNull();
    for (const g of plants()) expect(g.getAttribute('aria-describedby')).toBeNull();
  });

  it('shows every field on pointer enter, including the warning glyph, name and message', () => {
    render(<PlanView design={design} checkResult={check} />);
    fireEvent.pointerEnter(plants()[0]);
    const card = screen.getByTestId('hover-card');
    expect(within(card).getByText('Lavender of the Long Hills')).toBeTruthy();
    expect(within(card).getByText('Lavandula angustifolia')).toBeTruthy();
    expect(card.textContent).toContain('1.5 m');
    const list = within(card).getByTestId('hover-card-warnings');
    expect(list.querySelectorAll('li')).toHaveLength(1);
    expect(list.textContent).toContain(EFFECT_GLYPH.wilt);
    expect(list.textContent).toContain(EFFECT_NAME.wilt);
    expect(list.textContent).toContain('Too much sun here');
  });

  it('shows the card on keyboard focus', () => {
    render(<PlanView design={design} checkResult={check} />);
    fireEvent.focus(plants()[0]);
    const card = screen.getByTestId('hover-card');
    expect(within(card).getByText('Lavender of the Long Hills')).toBeTruthy();
    expect(within(card).getByText('Lavandula angustifolia')).toBeTruthy();
    expect(card.textContent).toContain('1.5 m');
    expect(within(card).getByTestId('hover-card-warnings').textContent).toContain('Too much sun here');
  });

  it('shows no warning list for a plant without warnings', () => {
    render(<PlanView design={design} checkResult={check} />);
    fireEvent.pointerEnter(plants()[1]);
    const card = screen.getByTestId('hover-card');
    expect(within(card).getByText('Lavender of the Long Hills')).toBeTruthy();
    expect(within(card).queryByTestId('hover-card-warnings')).toBeNull();
  });

  it('shows the plantId when the Check_Result has no entry for the plant', () => {
    render(<PlanView design={design} checkResult={check} />);
    fireEvent.pointerEnter(plants()[2]);
    const card = screen.getByTestId('hover-card');
    expect(within(card).getByText('mystery')).toBeTruthy();
    expect(within(card).queryByTestId('hover-card-warnings')).toBeNull();
  });

  it('shows the plantId without any Check_Result', () => {
    render(<PlanView design={design} />);
    fireEvent.pointerEnter(plants()[0]);
    expect(within(screen.getByTestId('hover-card')).getByText('lav')).toBeTruthy();
  });

  it('hides the card on pointer leave', () => {
    render(<PlanView design={design} checkResult={check} />);
    fireEvent.pointerEnter(plants()[0]);
    fireEvent.pointerLeave(plants()[0]);
    expect(screen.queryByTestId('hover-card')).toBeNull();
  });

  it('hides the card on blur', () => {
    render(<PlanView design={design} checkResult={check} />);
    fireEvent.focus(plants()[0]);
    fireEvent.blur(plants()[0]);
    expect(screen.queryByTestId('hover-card')).toBeNull();
  });

  it('keeps the card on pointer leave while the plant still has focus', () => {
    render(<PlanView design={design} checkResult={check} />);
    fireEvent.pointerEnter(plants()[0]);
    fireEvent.focus(plants()[0]);
    fireEvent.pointerLeave(plants()[0]);
    expect(screen.getByTestId('hover-card')).toBeTruthy();
    fireEvent.blur(plants()[0]);
    expect(screen.queryByTestId('hover-card')).toBeNull();
  });

  it('keeps the card on blur while the pointer is still over the plant', () => {
    render(<PlanView design={design} checkResult={check} />);
    fireEvent.focus(plants()[0]);
    fireEvent.pointerEnter(plants()[0]);
    fireEvent.blur(plants()[0]);
    expect(screen.getByTestId('hover-card')).toBeTruthy();
    fireEvent.pointerLeave(plants()[0]);
    expect(screen.queryByTestId('hover-card')).toBeNull();
  });

  it('hides the card on Escape when nothing is selected', () => {
    render(<PlanView design={design} checkResult={check} />);
    fireEvent.pointerEnter(plants()[0]);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByTestId('hover-card')).toBeNull();
  });

  it('hides the card while panning and shows it again afterwards', () => {
    const { container } = render(<PlanView design={design} checkResult={check} />);
    const svg = container.querySelector('svg.plan-view__svg')!;
    fireEvent.pointerEnter(plants()[0]);
    expect(screen.getByTestId('hover-card')).toBeTruthy();
    fireEvent.pointerDown(svg, { pointerId: 1, clientX: 10, clientY: 10 });
    expect(screen.queryByTestId('hover-card')).toBeNull();
    fireEvent.pointerUp(svg, { pointerId: 1, clientX: 10, clientY: 10 });
    expect(screen.getByTestId('hover-card')).toBeTruthy();
  });

  it('shows one card at a time, preferring the focused plant', () => {
    render(<PlanView design={design} checkResult={check} />);
    fireEvent.pointerEnter(plants()[1]);
    fireEvent.focus(plants()[0]);
    expect(screen.getAllByTestId('hover-card')).toHaveLength(1);
    expect(within(screen.getByTestId('hover-card')).getByTestId('hover-card-warnings')).toBeTruthy();
    fireEvent.blur(plants()[0]);
    expect(screen.getAllByTestId('hover-card')).toHaveLength(1);
    expect(screen.queryByTestId('hover-card-warnings')).toBeNull();
  });

  it('sets aria-describedby only on the plant whose card is shown, and keeps its accessible name', () => {
    render(<PlanView design={design} checkResult={check} />);
    const [a, b] = plants();
    fireEvent.pointerEnter(a);
    const card = screen.getByTestId('hover-card');
    expect(a.getAttribute('aria-describedby')).toBe(card.id);
    expect(a.getAttribute('aria-label')).toBe('Lavender of the Long Hills');
    expect(b.getAttribute('aria-describedby')).toBeNull();
    fireEvent.pointerLeave(a);
    expect(a.getAttribute('aria-describedby')).toBeNull();
    expect(a.getAttribute('aria-label')).toBe('Lavender of the Long Hills');
  });

  it('does not hide the bed label when a plant card is shown', () => {
    render(<PlanView design={design} checkResult={check} />);
    const labels = () => screen.getByTestId('bed-labels').textContent;
    expect(labels()).toContain('Bed One');
    fireEvent.pointerEnter(plants()[0]);
    expect(labels()).toContain('Bed One');
    fireEvent.pointerLeave(plants()[0]);
    expect(labels()).toContain('Bed One');
  });
});
