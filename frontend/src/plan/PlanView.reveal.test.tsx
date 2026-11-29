import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PlanView } from './PlanView';
import type { CheckResult, Design } from '../api/types';

// Validates: Requirements 25.1, 25.2, 25.3, 25.4

const REVEAL = 'plan-view__effect--reveal';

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
    structures: [],
    beds: [{ id: 'b1', name: 'Bed', surface: 'mulch', polygon: SQUARE(1, 1, 7) }],
    plantPlacements: [
      { id: 'p1', plantId: 'lav', bedId: 'b1', position: [3, 3], spread: 1 },
      { id: 'p2', plantId: 'lav', bedId: 'b1', position: [5, 3], spread: 1 },
    ],
  } as unknown as Design;
}

function makeCheck(kinds: Array<[string, string]>): CheckResult {
  return {
    beds: [],
    warnings: kinds.map(([kind, placementId]) => ({
      plantId: 'lav',
      kind,
      message: `msg-${kind}`,
      placementId,
      bedId: 'b1',
    })),
    unknownPlantIds: [],
    plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
    location: {},
  } as unknown as CheckResult;
}

function setReducedMotion(on: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: on && query.includes('reduce'),
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  })) as unknown as typeof window.matchMedia;
}

function revealed(container: HTMLElement): Element[] {
  return Array.from(container.querySelectorAll(`.${REVEAL}`));
}

describe('PlanView reveal of new warnings', () => {
  const originalMatchMedia = window.matchMedia;

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
    setReducedMotion(false);
  });
  afterEach(() => {
    window.matchMedia = originalMatchMedia;
    vi.restoreAllMocks();
  });

  it('shows no reveal when the first Check_Result arrives (baseline)', () => {
    const design = makeDesign();
    const { container, rerender } = render(<PlanView design={design} checkResult={null} />);
    rerender(<PlanView design={design} checkResult={makeCheck([['possum', 'p1']])} />);
    expect(screen.getByTestId('effect-eyes')).toBeTruthy();
    expect(revealed(container)).toHaveLength(0);
  });

  it('reveals the Effect of a new warning on the same design, and only that Effect', () => {
    const design = makeDesign();
    const { container, rerender } = render(<PlanView design={design} checkResult={null} />);
    rerender(<PlanView design={design} checkResult={makeCheck([['possum', 'p1']])} />);
    rerender(<PlanView design={design} checkResult={makeCheck([['possum', 'p1'], ['sulk', 'p1']])} />);

    expect(screen.getByTestId('effect-ghost').classList.contains(REVEAL)).toBe(true);
    expect(screen.getByTestId('effect-eyes').classList.contains(REVEAL)).toBe(false);
    expect(container.querySelector('.plan-view__plant-symbol--ghost')!.classList.contains(REVEAL)).toBe(true);
  });

  it('reveals a new "!" mark on a plant', () => {
    const design = makeDesign();
    const { container, rerender } = render(<PlanView design={design} checkResult={null} />);
    rerender(<PlanView design={design} checkResult={makeCheck([['possum', 'p1']])} />);
    rerender(<PlanView design={design} checkResult={makeCheck([['possum', 'p1'], ['crowding', 'p2']])} />);

    const marks = screen.getAllByTestId('plant-warning');
    expect(marks).toHaveLength(2);
    expect(marks[0].classList.contains(REVEAL)).toBe(false); // p1: possum only, unchanged
    expect(marks[1].classList.contains(REVEAL)).toBe(true); // p2: new crowding "!"
    expect(container.querySelectorAll(`.${REVEAL}`)).toHaveLength(1);
    expect(screen.getByTestId('effect-eyes').classList.contains(REVEAL)).toBe(false);
  });

  it('drops the reveal when a later Check_Result adds nothing new', () => {
    const design = makeDesign();
    const { container, rerender } = render(<PlanView design={design} checkResult={null} />);
    rerender(<PlanView design={design} checkResult={makeCheck([['possum', 'p1']])} />);
    rerender(<PlanView design={design} checkResult={makeCheck([['possum', 'p1'], ['sulk', 'p1']])} />);
    expect(revealed(container).length).toBeGreaterThan(0);
    rerender(<PlanView design={design} checkResult={makeCheck([['possum', 'p1'], ['sulk', 'p1']])} />);
    expect(revealed(container)).toHaveLength(0);
  });

  it('plays no reveal for a Check_Result loaded for a different design', () => {
    const d1 = makeDesign('d1');
    const d2 = makeDesign('d2');
    const { container, rerender } = render(<PlanView design={d1} checkResult={null} />);
    rerender(<PlanView design={d1} checkResult={makeCheck([['possum', 'p1']])} />);
    rerender(<PlanView design={d1} checkResult={makeCheck([['possum', 'p1'], ['sulk', 'p1']])} />);
    expect(revealed(container).length).toBeGreaterThan(0);

    // Switch design while the old Check_Result is still on screen, then the new design's result arrives.
    const stale = makeCheck([['possum', 'p1'], ['sulk', 'p1']]);
    rerender(<PlanView design={d2} checkResult={stale} />);
    expect(revealed(container)).toHaveLength(0);
    rerender(<PlanView design={d2} checkResult={makeCheck([['scorch', 'p1'], ['crowding', 'p2']])} />);
    expect(revealed(container)).toHaveLength(0);

    // A later change on the same (new) design reveals again.
    rerender(
      <PlanView design={d2} checkResult={makeCheck([['scorch', 'p1'], ['crowding', 'p2'], ['possum', 'p2']])} />,
    );
    expect(screen.getByTestId('effect-eyes').classList.contains(REVEAL)).toBe(true);
  });

  it('shows the new Effect with no reveal class under reduced motion', () => {
    setReducedMotion(true);
    const design = makeDesign();
    const { container, rerender } = render(<PlanView design={design} checkResult={null} />);
    rerender(<PlanView design={design} checkResult={makeCheck([['possum', 'p1']])} />);
    rerender(<PlanView design={design} checkResult={makeCheck([['possum', 'p1'], ['sulk', 'p1']])} />);

    expect(screen.getByTestId('effect-ghost')).toBeTruthy();
    expect(revealed(container)).toHaveLength(0);
  });

  describe('styles', () => {
    const theme = readFileSync(resolve(__dirname, '../styles/theme.css'), 'utf8');
    const css = readFileSync(resolve(__dirname, './PlanView.css'), 'utf8');

    it('keeps --reveal-duration at or under 1 second', () => {
      const m = /--reveal-duration:\s*([\d.]+)(ms|s)\b/.exec(theme);
      expect(m).not.toBeNull();
      const seconds = m![2] === 'ms' ? parseFloat(m![1]) / 1000 : parseFloat(m![1]);
      expect(seconds).toBeGreaterThan(0);
      expect(seconds).toBeLessThanOrEqual(1);
    });

    it('applies the reveal animation only when reduced motion is not requested', () => {
      const block = /@media \(prefers-reduced-motion: no-preference\)\s*\{[\s\S]*?plan-view__effect--reveal[\s\S]*?var\(--reveal-duration\)/.exec(
        css,
      );
      expect(block).not.toBeNull();
      const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\)\s*\{[\s\S]*?\r?\n\}/g, '');
      expect(outside).not.toContain('var(--reveal-duration)');
    });
  });
});
