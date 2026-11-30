// Task 13.1 (failing first): warning effects show as icons only (16.17, 21.15) and the enclosure
// name is not drawn inside the bed it covers (16.18, 21.16).
// Validates: Requirements 16.17, 16.18, 21.15, 21.16
// These tests are expected to fail until task 13.4 removes the captions and the in-bed enclosure name.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PlanView } from './PlanView';
import { EFFECT_ALT_TEXT, EFFECT_GLYPH } from '../plants/effectInfo';
import { bed, makeDesign, rect, structure } from './landscapeTestKit';
import type { CheckResult } from '../api/types';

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

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Plan_View warning effects are icons only (16.17, 21.15)', () => {
  const design = makeDesign({
    beds: [bed('b1', 'Bed', rect(1, 1, 8, 7))],
    plantPlacements: [
      { id: 'p1', plantId: 'lav', bedId: 'b1', position: [3, 3], spread: 1 },
      { id: 'p2', plantId: 'lav', bedId: 'b1', position: [6, 3], spread: 1 },
    ],
  });
  const check = makeCheck([['scorch', 'p1'], ['sulk', 'p2']]); // wilt and ghost

  it('draws the wilt and ghost effects as icons with a text alternative', () => {
    render(<PlanView design={design} checkResult={check} />);
    const wilt = screen.getByTestId('effect-wilt');
    const ghost = screen.getByTestId('effect-ghost');
    expect(wilt.getAttribute('role')).toBe('img');
    expect(wilt.getAttribute('aria-label')).toBe(EFFECT_ALT_TEXT.wilt);
    expect(wilt.textContent).toBe(EFFECT_GLYPH.wilt);
    expect(ghost.getAttribute('role')).toBe('img');
    expect(ghost.getAttribute('aria-label')).toBe(EFFECT_ALT_TEXT.ghost);
    expect(ghost.textContent).toBe(EFFECT_GLYPH.ghost);
  });

  it('draws no "wilt" or "ghost" text caption beside any plant', () => {
    const { container } = render(<PlanView design={design} checkResult={check} />);
    expect(container.querySelector('.plan-view__effect-name')).toBeNull();
    const svg = container.querySelector('svg.plan-view__svg')!;
    const captions = Array.from(svg.querySelectorAll('text'))
      .map((t) => (t.textContent ?? '').trim())
      .filter((t) => /\b(wilt|ghost)\b/i.test(t));
    expect(captions).toEqual([]);
    for (const plant of screen.getAllByTestId('plant')) {
      for (const t of Array.from(plant.querySelectorAll('text'))) {
        expect(t.textContent ?? '').not.toMatch(/\b(wilt|ghost)\b/i);
      }
    }
  });

  it('draws no caption beside the eyes effect either', () => {
    const { container } = render(
      <PlanView design={design} checkResult={makeCheck([['possum', 'p1']])} />,
    );
    expect(screen.getByTestId('effect-eyes').textContent).toBe(EFFECT_GLYPH.eyes);
    expect(container.querySelector('.plan-view__effect-name')).toBeNull();
  });
});

describe('Plan_View enclosure name (16.18, 21.16)', () => {
  const enclosure = structure('e1', 'Herb Enclosure', 'netted_enclosure', rect(1, 1, 6, 5));
  const covered = bed('b1', 'Herb Bed', rect(2, 2, 3, 3), { enclosureId: 'e1' });

  it('does not draw the enclosure name as text anywhere in the plan drawing', () => {
    const { container } = render(<PlanView design={makeDesign({ structures: [enclosure], beds: [covered] })} />);
    expect(screen.queryByText('Herb Enclosure')).toBeNull();
    const svg = container.querySelector('svg.plan-view__svg')!;
    const texts = Array.from(svg.querySelectorAll('text')).map((t) => t.textContent);
    expect(texts).not.toContain('Herb Enclosure');
    expect(screen.getByTestId('label-layer').textContent).not.toContain('Herb Enclosure');
    // The covered bed keeps its own label.
    expect(texts).toContain('Herb Bed');
  });

  it('shows the enclosure name in its hover tooltip', () => {
    render(<PlanView design={makeDesign({ structures: [enclosure], beds: [covered] })} />);
    const group = document.querySelector('[data-testid="structure"][aria-label="Herb Enclosure"]')!;
    expect(group.querySelector('title')!.textContent).toBe('Herb Enclosure (netted_enclosure), height 2 m');
  });
});
