import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { PlanView } from './PlanView';
import { createPlanTransform } from './transform';
import type { CheckResult, Design, PlantPlacement } from '../api/types';

// Validates: Requirements 14.8, 18.1, 18.2

function placement(id: string, plantId: string, x: number, y: number, spread: number): PlantPlacement {
  return { id, plantId, bedId: 'b1', position: [x, y], spread } as PlantPlacement;
}

function makeDesign(plantPlacements: PlantPlacement[]): Design {
  return {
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
    plantPlacements,
  };
}

function makeCheck(warnings: CheckResult['warnings']): CheckResult {
  return {
    beds: [],
    warnings,
    unknownPlantIds: [],
    plants: {
      lav: { commonName: 'Lavender of the Long Hills', botanicalName: 'Lavandula angustifolia' },
    },
    location: {},
  } as unknown as CheckResult;
}

describe('PlanView plants', () => {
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

  it('draws one circle per placement, diameter spread * scale', () => {
    const design = makeDesign([placement('p1', 'lav', 3, 3, 1), placement('p2', 'lav', 5, 5, 2)]);
    render(<PlanView design={design} />);
    const plants = screen.getAllByTestId('plant');
    expect(plants).toHaveLength(2);
    // Each symbol is a path within spread / 2 metres of its centre, drawn at the plan scale.
    const r = plants.map((g, i) => {
      expect(g.querySelector('circle')).toBeNull();
      const d = g.querySelector('path.plan-view__plant-symbol-outline')!.getAttribute('d')!;
      const extent = Math.max(...(d.match(/-?\d+\.\d+/g) ?? []).map((v) => Math.abs(Number(v))));
      const spread = i + 1;
      expect(extent).toBeGreaterThan(0);
      expect(extent).toBeLessThanOrEqual(spread / 2);
      const scale = Number(/scale\(([-\d.e]+)\)/.exec(g.querySelector('.plan-view__plant-symbol')!.getAttribute('transform')!)![1]);
      return (spread * scale) / 2;
    });
    expect(r[0]).toBeGreaterThan(0);
    expect(r[1] / r[0]).toBeCloseTo(2, 5);
    // Scale: lot is 20 m wide inside 800 px with margin, so 1 m is at most 40 px.
    expect(r[0] * 2).toBeGreaterThan(5);
    expect(r[0] * 2).toBeLessThanOrEqual(40);
  });

  it('draws plants after beds in document order', () => {
    const { container } = render(<PlanView design={makeDesign([placement('p1', 'lav', 3, 3, 1)])} />);
    const nodes = Array.from(container.querySelectorAll('[data-testid="bed"], [data-testid="plant"]'));
    const firstPlant = nodes.findIndex((n) => n.getAttribute('data-testid') === 'plant');
    const lastBed = nodes.map((n) => n.getAttribute('data-testid')).lastIndexOf('bed');
    expect(firstPlant).toBeGreaterThan(lastBed);
  });

  it('falls back to the plantId for the name and tooltip without a Check_Result', () => {
    render(<PlanView design={makeDesign([placement('p1', 'lav', 3, 3, 1.5)])} />);
    const g = screen.getByTestId('plant');
    expect(g.querySelector('text')).toBeNull();
    expect(g.getAttribute('aria-label')).toBe('lav');
    expect(g.querySelector('title')!.textContent).toBe('lav, spread 1.5 m');
  });

  it('falls back to the plantId when the plant is missing from the Check_Result', () => {
    render(<PlanView design={makeDesign([placement('p1', 'ghost', 3, 3, 1)])} checkResult={makeCheck([])} />);
    const g = screen.getByTestId('plant');
    expect(g.querySelector('text')).toBeNull();
    expect(g.getAttribute('aria-label')).toBe('ghost');
  });

  it('draws no plant label and shows the full names in the tooltip', () => {
    render(<PlanView design={makeDesign([placement('p1', 'lav', 3, 3, 3)])} checkResult={makeCheck([])} />);
    const g = screen.getByTestId('plant');
    expect(g.querySelector('text')).toBeNull();
    expect(g.querySelector('title')!.textContent).toBe(
      'Lavender of the Long Hills (Lavandula angustifolia), spread 3 m',
    );
  });

  it('shows the warning style and text alternative only for placements with Warnings', () => {
    const design = makeDesign([placement('p1', 'lav', 3, 3, 1), placement('p2', 'lav', 6, 6, 1)]);
    const check = makeCheck([
      { plantId: 'lav', kind: 'scorch', message: 'Too hot', placementId: 'p1', bedId: 'b1' },
      { plantId: 'lav', kind: 'sulk', message: 'Too dim', placementId: 'p1', bedId: 'b1' },
    ] as CheckResult['warnings']);
    render(<PlanView design={design} checkResult={check} />);
    const [warned, clean] = screen.getAllByTestId('plant');

    expect(warned.getAttribute('class')).toContain('plan-view__plant--warning');
    expect(warned.querySelector('[data-testid="plant-warning"]')!.getAttribute('aria-label')).toBe('2 warnings');
    expect(warned.querySelector('.plan-view__plant-warning-text')!.textContent).toBe('2 warnings');

    expect(clean.getAttribute('class')).not.toContain('plan-view__plant--warning');
    expect(clean.querySelector('[data-testid="plant-warning"]')).toBeNull();
  });

  // Validates: Requirements 14.6, 14.9, 18.8, 23.1, 23.2, 23.3
  describe('skull and bang marks', () => {
    function renderWith(kinds: string[]) {
      const warnings = kinds.map((kind) => ({
        plantId: 'lav',
        kind,
        message: 'm',
        placementId: 'p1',
        bedId: 'b1',
      })) as unknown as CheckResult['warnings'];
      return render(
        <PlanView design={makeDesign([placement('p1', 'lav', 3, 3, 1)])} checkResult={makeCheck(warnings)} />,
      );
    }
    const glyph = (c: HTMLElement) => c.querySelector('.plan-view__plant-warning-glyph');

    it('shows the skull and no "!" for pet_toxic', () => {
      const { container } = renderWith(['pet_toxic']);
      expect(screen.getByRole('img', { name: 'toxic to pets' })).toBeTruthy();
      expect(glyph(container)).toBeNull();
      expect(screen.getByTestId('plant').getAttribute('data-warning-count')).toBe('1');
      expect(screen.getByTestId('plant').getAttribute('class')).toContain('plan-view__plant--warning');
    });

    it.each([['pet_unlisted'], ['crowding']])('shows "!" and no skull for %s', (kind) => {
      const { container } = renderWith([kind]);
      expect(screen.queryByRole('img', { name: 'toxic to pets' })).toBeNull();
      expect(glyph(container)!.textContent).toBe('!');
    });

    it.each([
      ['scorch', 'brown', 'wilt', 'wilting: too much sun'],
      ['sulk', 'ghost', 'ghost', 'ghostly: too little sun'],
    ])('draws the %s fill with no "!" and an Effect text equivalent', (kind, fill, effect, alt) => {
      const { container } = renderWith([kind]);
      expect(glyph(container)).toBeNull();
      expect(screen.getByTestId('plant').getAttribute('data-fill')).toBe(fill);
      expect(container.querySelector(`.plan-view__plant-symbol--${fill}`)).toBeTruthy();
      expect(screen.getByTestId(`effect-${effect}`).getAttribute('aria-label')).toBe(alt);
    });

    it('draws the eyes glyph beside the plant together with the single fill and a mark', () => {
      const { container } = renderWith(['possum', 'scorch', 'sulk', 'pet_unlisted']);
      expect(screen.getByTestId('effect-eyes')).toBeTruthy();
      expect(container.querySelectorAll('.plan-view__plant-symbol')).toHaveLength(1);
      expect(screen.getByTestId('plant').getAttribute('data-fill')).toBe('brown');
      expect(glyph(container)!.textContent).toBe('!');
      expect(screen.queryByTestId('effect-ghost')).toBeNull();
    });

    it('puts every warning message and detail in the tooltip', () => {
      const warnings = [
        { plantId: 'lav', kind: 'scorch', message: 'Too hot', detail: 'More info', placementId: 'p1', bedId: 'b1' },
        { plantId: 'lav', kind: 'pet_unlisted', message: 'No data', placementId: 'p1', bedId: 'b1' },
      ] as unknown as CheckResult['warnings'];
      render(<PlanView design={makeDesign([placement('p1', 'lav', 3, 3, 1)])} checkResult={makeCheck(warnings)} />);
      const text = screen.getByTestId('plant').querySelector('title')!.textContent!;
      expect(text).toContain('Too hot More info');
      expect(text).toContain('No data');
    });

    it('shows the skull when pet_toxic is combined with another Warning', () => {
      const { container } = renderWith(['scorch', 'pet_toxic']);
      expect(screen.getByRole('img', { name: 'toxic to pets' })).toBeTruthy();
      expect(glyph(container)).toBeNull();
      expect(screen.getByTestId('plant-warning').getAttribute('aria-label')).toBe('2 warnings');
    });
  });

  // Regression: placing a plant drew a panel-sized skull off the lot and zoomed the plan out.
  describe('fit and mark sizes do not depend on placements', () => {
    const LOT_BOX = { minX: 0, minY: 0, width: 20, height: 10 };
    const MARGIN = 24; // FALLBACK_MARGIN_PX: jsdom does not load theme.css
    const SKULL_PX = 18; // --skull-size fallback
    const BADGE_R_PX = 7; // --warning-mark-size fallback (14px) / 2

    function warning(kind: string, placementId: string) {
      return { plantId: 'lav', kind, message: 'm', placementId, bedId: 'b1' };
    }

    // pet_toxic inside the lot, pet_unlisted on the lot corner and partly outside, a large clean one partly outside.
    const placements = [
      placement('p1', 'lav', 3, 3, 1),
      placement('p2', 'lav', 19.5, 0.5, 3),
      placement('p3', 'lav', -1, 5, 6),
    ];
    const check = makeCheck([warning('pet_toxic', 'p1'), warning('pet_unlisted', 'p2')] as unknown as CheckResult['warnings']);

    function fitSnapshot(container: HTMLElement) {
      const svg = container.querySelector('svg.plan-view__svg')!;
      const bar = screen.getByTestId('scale-bar');
      return {
        viewBox: svg.getAttribute('viewBox'),
        lot: container.querySelector('.plan-view__lot')!.getAttribute('points'),
        barPath: bar.querySelector('path')!.getAttribute('d'),
        barLabel: bar.querySelector('text')!.textContent,
        bed: container.querySelector('.plan-view__bed')!.getAttribute('points'),
      };
    }

    function expectedTransform(width: number, height: number) {
      const t = createPlanTransform(LOT_BOX, { width, height }, MARGIN);
      if (!t.ok) throw new Error(t.error);
      return t.value;
    }

    function setPanel(width: number, height: number) {
      vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
        width, height, x: 0, y: 0, top: 0, left: 0, right: width, bottom: height, toJSON: () => ({}),
      });
    }

    it('keeps the viewBox, lot, beds and scale bar unchanged when placements and marks are added', () => {
      const before = render(<PlanView design={makeDesign([])} />);
      const empty = fitSnapshot(before.container);
      before.unmount();

      const after = render(<PlanView design={makeDesign(placements)} checkResult={check} />);
      expect(screen.getAllByTestId('plant-warning')).toHaveLength(2);
      expect(fitSnapshot(after.container)).toEqual(empty);
      expect(empty.viewBox).toBe('0 0 800 600');
      expect(empty.barLabel).toBe('5 m');
    });

    it('draws circles spread/2 * scale in screen units and centres fixed-size marks on toScreen(position)', () => {
      const t = expectedTransform(800, 600);
      render(<PlanView design={makeDesign(placements)} checkResult={check} />);
      const groups = screen.getAllByTestId('plant');
      groups.forEach((g, i) => {
        const p = placements[i];
        const [sx, sy] = t.toScreen(p.position);
        const root = g.querySelector('.plan-view__plant-symbol')!;
        expect(root.querySelector('circle')).toBeNull();
        expect(root.querySelector('path.plan-view__plant-symbol-outline')).toBeTruthy();
        const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(root.getAttribute('transform')!)!;
        expect(Number(m[3])).toBeCloseTo(t.scale, 9);
        expect(Number(m[1])).toBeCloseTo(sx, 9);
        expect(Number(m[2])).toBeCloseTo(sy, 9);
        const mark = g.querySelector('[data-testid="plant-warning"]');
        if (mark) expect(mark.getAttribute('transform')).toBe(`translate(${sx} ${sy})`);
      });

      const skull = within(groups[0]).getByRole('img', { name: 'toxic to pets' });
      expect(skull.getAttribute('width')).toBe(String(SKULL_PX));
      expect(skull.getAttribute('height')).toBe(String(SKULL_PX));
      expect(skull.getAttribute('x')).toBe(String(-SKULL_PX / 2));
      expect(skull.getAttribute('y')).toBe(String(-SKULL_PX / 2));
      // The size must be an attribute: Chrome ignores CSS width/height on a nested <svg>.
      expect(skull.getAttribute('style')).toBeNull();

      const badge = groups[1].querySelector('.plan-view__plant-warning-badge')!;
      expect(badge.getAttribute('r')).toBe(String(BADGE_R_PX));
      expect(groups[1].querySelector('.plan-view__plant-warning-glyph')!.textContent).toBe('!');
    });

    it('gives marks the same pixel size at every plan scale, while circles follow the scale', () => {
      const sizes = (container: HTMLElement) => ({
        skull: ['x', 'y', 'width', 'height'].map((a) =>
          container.querySelector('svg.skull-mark')!.getAttribute(a),
        ),
        badge: container.querySelector('.plan-view__plant-warning-badge')!.getAttribute('r'),
        circle: Number(/scale\(([-\d.e]+)\)/.exec(container.querySelector('.plan-view__plant-symbol')!.getAttribute('transform')!)![1]),
      });
      const small = render(<PlanView design={makeDesign(placements)} checkResult={check} />);
      const a = sizes(small.container);
      small.unmount();

      setPanel(1600, 1200);
      const large = render(<PlanView design={makeDesign(placements)} checkResult={check} />);
      const b = sizes(large.container);

      expect(b.skull).toEqual(a.skull);
      expect(b.badge).toBe(a.badge);
      const ratio = expectedTransform(1600, 1200).scale / expectedTransform(800, 600).scale;
      expect(b.circle / a.circle).toBeCloseTo(ratio, 9);
    });
  });

  it('shows no warning marks without a Check_Result', () => {
    render(<PlanView design={makeDesign([placement('p1', 'lav', 3, 3, 1)])} />);
    expect(screen.queryByTestId('plant-warning')).toBeNull();
  });
});
