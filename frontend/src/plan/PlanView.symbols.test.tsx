import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PlanView } from './PlanView';
import { symbolFor } from '../plants/symbolFor';
import { plantFillFor } from '../plants/plantFill';
import type { CheckResult, Design, WarningKind } from '../api/types';

// Validates: Requirements 2.4, 2.5, 3.1, 3.2, 3.4, 3.5, 3.6, 3.7, 3.8, 12.9

const SQUARE = (x: number, y: number, s: number): [number, number][] => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

function makeDesign(opts: { spread?: number; position?: [number, number] } = {}): Design {
  return {
    id: 'd1',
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
      {
        id: 'p1',
        plantId: 'lav',
        bedId: 'b1',
        position: opts.position ?? [3, 3],
        spread: opts.spread ?? 1,
      },
    ],
  } as unknown as Design;
}

function makeCheck(category?: string, kinds: string[] = []): CheckResult {
  return {
    beds: [],
    warnings: kinds.map((kind) => ({
      plantId: 'lav',
      kind,
      message: `msg-${kind}`,
      placementId: 'p1',
      bedId: 'b1',
    })),
    unknownPlantIds: [],
    plants: {
      lav: { commonName: 'Lavender', botanicalName: 'Lavandula', ...(category ? { category } : {}) },
    },
    location: {},
  } as unknown as CheckResult;
}

function symbolRoot(container: HTMLElement): SVGGElement {
  return container.querySelector('.plan-view__plant-symbol') as SVGGElement;
}

function parseTransform(el: Element): { tx: number; ty: number; scale: number } {
  const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(el.getAttribute('transform') ?? '');
  expect(m).not.toBeNull();
  return { tx: Number(m![1]), ty: Number(m![2]), scale: Number(m![3]) };
}

/** Largest absolute coordinate in a path made of M, L, Q and Z commands. */
function maxExtent(d: string): number {
  const nums = d.match(/-?\d+(\.\d+)?(e-?\d+)?/g) ?? [];
  return Math.max(...nums.map((n) => Math.abs(Number(n))));
}

describe('PlanView plant symbols', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('draws a symbol path and no circle for a plant', () => {
    const { container } = render(<PlanView design={makeDesign()} checkResult={makeCheck('shrub')} />);
    const plant = screen.getByTestId('plant');
    expect(plant.querySelector('.plan-view__plant-symbol-outline')!.getAttribute('d')).toBeTruthy();
    expect(plant.querySelector('circle')).toBeNull();
    expect(symbolRoot(container)).not.toBeNull();
  });

  it('sizes the symbol by spread * scale and centres it on the plant', () => {
    const small = render(<PlanView design={makeDesign({ spread: 1 })} checkResult={makeCheck('shrub')} />);
    const t1 = parseTransform(symbolRoot(small.container));
    const d1 = small.container.querySelector('.plan-view__plant-symbol-outline')!.getAttribute('d')!;
    small.unmount();
    const big = render(<PlanView design={makeDesign({ spread: 2 })} checkResult={makeCheck('shrub')} />);
    const t2 = parseTransform(symbolRoot(big.container));
    const d2 = big.container.querySelector('.plan-view__plant-symbol-outline')!.getAttribute('d')!;

    expect(t1.scale).toBeGreaterThan(0);
    expect(t2.scale).toBeCloseTo(t1.scale, 9);
    expect(d1).toBe(symbolFor('canopy', 1, 'p1').outline);
    expect(d2).toBe(symbolFor('canopy', 2, 'p1').outline);
    // The drawn extent in pixels stays within spread * scale / 2 and grows with the spread.
    expect(maxExtent(d1) * t1.scale).toBeLessThanOrEqual((1 * t1.scale) / 2 + 1e-9);
    expect(maxExtent(d2) * t2.scale).toBeLessThanOrEqual((2 * t2.scale) / 2 + 1e-9);
    expect(maxExtent(d2)).toBeGreaterThan(maxExtent(d1));
  });

  it('keeps every existing Effect, mark and test id for a plant with Warnings', () => {
    const kinds: WarningKind[] = ['pet_toxic', 'crowding', 'possum'];
    const { container } = render(<PlanView design={makeDesign()} checkResult={makeCheck('shrub', kinds)} />);
    const plant = screen.getByTestId('plant');
    expect(plant.getAttribute('data-warning-count')).toBe('3');
    expect(plant.getAttribute('data-fill')).toBe(plantFillFor(kinds));
    expect(plant.getAttribute('role')).toBe('button');
    expect(plant.getAttribute('aria-label')).toBe('Lavender');
    expect(plant.getAttribute('class')).toContain('plan-view__plant--warning');
    const warning = screen.getByTestId('plant-warning');
    expect(warning.getAttribute('aria-label')).toBe('3 warnings');
    expect(screen.getByTestId('effect-eyes')).toBeTruthy();
    expect(container.querySelectorAll('[data-testid="plant"]').length).toBe(1);
    expect(plant.querySelector('title')!.textContent).toContain('3 warnings');
    // The fill class sits on the symbol root, not on the plant group.
    const fill = plant.getAttribute('data-fill')!;
    if (fill !== 'normal') {
      expect(symbolRoot(container).getAttribute('class')).toContain(`plan-view__plant-symbol--${fill}`);
    }
  });

  it('keeps the skull mark and the bang mark', () => {
    const skull = render(<PlanView design={makeDesign()} checkResult={makeCheck('shrub', ['pet_toxic'])} />);
    expect(screen.getByRole('img', { name: 'toxic to pets' })).toBeTruthy();
    skull.unmount();
    const bang = render(<PlanView design={makeDesign()} checkResult={makeCheck('shrub', ['crowding'])} />);
    expect(bang.container.querySelector('.plan-view__plant-warning-glyph')!.textContent).toBe('!');
  });

  it('renders the canopy style when the category is missing', () => {
    const missing = render(<PlanView design={makeDesign()} checkResult={makeCheck()} />);
    const root = symbolRoot(missing.container);
    expect(root.getAttribute('class')).toContain('plan-view__plant-symbol--canopy');
    const d = missing.container.querySelector('.plan-view__plant-symbol-outline')!.getAttribute('d');
    expect(d).toBe(symbolFor('canopy', 1, 'p1').outline);
    missing.unmount();

    const noCheck = render(<PlanView design={makeDesign()} checkResult={null} />);
    expect(symbolRoot(noCheck.container).getAttribute('class')).toContain('plan-view__plant-symbol--canopy');
  });

  it('draws the same symbol after a position change and a re-render', () => {
    const { container, rerender } = render(
      <PlanView design={makeDesign({ position: [3, 3] })} checkResult={makeCheck('flowering')} />,
    );
    const layerPaths = () => ({
      outline: container.querySelector('.plan-view__plant-symbol-outline')!.getAttribute('d'),
      canopy: container.querySelector('.plan-view__plant-symbol-canopy')!.getAttribute('d'),
      sunlit: container.querySelector('.plan-view__plant-symbol-sunlit')!.getAttribute('d'),
      branches: container.querySelector('.plan-view__plant-symbol-branches')!.getAttribute('d'),
      highlights: container.querySelector('.plan-view__plant-symbol-highlights')!.getAttribute('d'),
    });
    const before = {
      ...layerPaths(),
      t: parseTransform(symbolRoot(container)),
    };
    rerender(<PlanView design={makeDesign({ position: [5, 4] })} checkResult={makeCheck('flowering')} />);
    const after = {
      ...layerPaths(),
      t: parseTransform(symbolRoot(container)),
    };
    for (const layer of ['outline', 'canopy', 'sunlit', 'branches', 'highlights'] as const) {
      expect(after[layer]).toBe(before[layer]);
    }
    expect(after.t.scale).toBeCloseTo(before.t.scale, 9);
    expect(after.t.tx).not.toBe(before.t.tx);
  });
});
