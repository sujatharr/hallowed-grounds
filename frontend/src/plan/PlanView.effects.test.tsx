import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { PlanView } from './PlanView';
import type { CheckResult, Design, Structure } from '../api/types';

// Validates: Requirements 5.1, 5.2, 5.5, 5.7, 5.8, 5.9, 6.4, 6.6, 7.2, 7.3, 7.4, 7.7, 7.8

const SQUARE = (x: number, y: number, s: number): [number, number][] => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

function structure(id: string, type: string, x: number): Structure {
  return { id, name: id, type, polygon: SQUARE(x, 11, 2) } as unknown as Structure;
}

function makeDesign(opts: { structures?: Structure[]; enclosureId?: string; placements?: number } = {}): Design {
  const count = opts.placements ?? 1;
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
    structures: opts.structures ?? [],
    beds: [
      {
        id: 'b1',
        name: 'Bed',
        surface: 'mulch',
        polygon: SQUARE(1, 1, 7),
        ...(opts.enclosureId ? { enclosureId: opts.enclosureId } : {}),
      },
    ],
    plantPlacements: Array.from({ length: count }, (_, i) => ({
      id: `p${i + 1}`,
      plantId: 'lav',
      bedId: 'b1',
      position: [3 + i * 2, 3],
      spread: 1,
    })),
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

describe('PlanView effects and Legend', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  describe('effects on a plant', () => {
    it('draws the skull for pet_toxic with an accessible text equivalent', () => {
      render(<PlanView design={makeDesign()} checkResult={makeCheck([['pet_toxic', 'p1']])} />);
      expect(screen.getByRole('img', { name: 'toxic to pets' })).toBeTruthy();
    });

    it('draws "!" and no skull for a warning with the bang effect', () => {
      const { container } = render(
        <PlanView design={makeDesign()} checkResult={makeCheck([['crowding', 'p1']])} />,
      );
      expect(container.querySelector('.plan-view__plant-warning-glyph')!.textContent).toBe('!');
      expect(screen.queryByRole('img', { name: 'toxic to pets' })).toBeNull();
    });

    it('draws eyes beside the plant for possum, with an accessible name that says "enclosure"', () => {
      render(<PlanView design={makeDesign()} checkResult={makeCheck([['possum', 'p1']])} />);
      const eyes = screen.getByTestId('effect-eyes');
      expect(eyes.getAttribute('aria-label')).toContain('enclosure');
    });

    it('draws eyes, one fill and a mark together for several kinds', () => {
      const { container } = render(
        <PlanView
          design={makeDesign()}
          checkResult={makeCheck([['possum', 'p1'], ['sulk', 'p1'], ['pet_unlisted', 'p1']])}
        />,
      );
      expect(screen.getByTestId('effect-eyes')).toBeTruthy();
      expect(screen.getByTestId('effect-ghost')).toBeTruthy();
      expect(container.querySelectorAll('.plan-view__plant-circle')).toHaveLength(1);
      expect(container.querySelector('.plan-view__plant-warning-glyph')).toBeTruthy();
    });

    it('draws a different glyph for each Effect', () => {
      const { container } = render(
        <PlanView
          design={makeDesign({ placements: 3 })}
          checkResult={makeCheck([['scorch', 'p1'], ['sulk', 'p2'], ['possum', 'p3']])}
        />,
      );
      const glyphs = Array.from(container.querySelectorAll('.plan-view__effect-glyph')).map((n) => n.textContent);
      expect(glyphs).toHaveLength(3);
      expect(new Set(glyphs).size).toBe(3);
    });

    it('shows the tooltip with every message', () => {
      render(
        <PlanView design={makeDesign()} checkResult={makeCheck([['scorch', 'p1'], ['possum', 'p1']])} />,
      );
      const title = screen.getByTestId('plant').querySelector('title')!.textContent!;
      expect(title).toContain('msg-scorch');
      expect(title).toContain('msg-possum');
    });
  });

  describe('no effect without a warning', () => {
    function expectNoEffects(container: HTMLElement) {
      expect(screen.getByTestId('plant').getAttribute('data-fill')).toBe('normal');
      expect(container.querySelector('[data-testid^="effect-"]')).toBeNull();
      expect(screen.queryByTestId('plant-warning')).toBeNull();
      expect(container.querySelector('.plan-view__plant-circle--brown, .plan-view__plant-circle--ghost')).toBeNull();
    }

    it('draws nothing when there is no Check_Result', () => {
      const { container } = render(<PlanView design={makeDesign()} />);
      expectNoEffects(container);
    });

    it('draws nothing when the Check_Result has no warnings', () => {
      const { container } = render(<PlanView design={makeDesign()} checkResult={makeCheck([])} />);
      expectNoEffects(container);
    });

    it('draws nothing for a placement that the warnings do not name', () => {
      const { container } = render(
        <PlanView design={makeDesign()} checkResult={makeCheck([['scorch', 'other']])} />,
      );
      expectNoEffects(container);
    });

    it('removes the effects when the Check_Result changes to one without the warning', () => {
      const design = makeDesign();
      const { container, rerender } = render(
        <PlanView design={design} checkResult={makeCheck([['scorch', 'p1'], ['possum', 'p1']])} />,
      );
      expect(screen.getByTestId('effect-wilt')).toBeTruthy();
      rerender(<PlanView design={design} checkResult={makeCheck([])} />);
      expectNoEffects(container);
    });
  });

  describe('Legend', () => {
    const legendEffects = (c: HTMLElement) =>
      Array.from(c.querySelectorAll('[data-testid^="legend-effect-"]')).map((n) =>
        n.getAttribute('data-testid')!.replace('legend-effect-', ''),
      );

    it('lists only the Effects present', () => {
      const { container } = render(
        <PlanView design={makeDesign()} checkResult={makeCheck([['scorch', 'p1'], ['pet_toxic', 'p1']])} />,
      );
      expect(legendEffects(container)).toEqual(['skull', 'wilt']);
      expect(screen.queryByTestId('legend-effect-eyes')).toBeNull();
      expect(screen.queryByTestId('legend-effect-ghost')).toBeNull();
      expect(screen.queryByTestId('legend-effect-bang')).toBeNull();
    });

    it('has no effect entries without warnings', () => {
      const { container } = render(<PlanView design={makeDesign()} checkResult={makeCheck([])} />);
      expect(legendEffects(container)).toEqual([]);
    });

    it('says "enclosure" for the eyes entry and the Protected marker, not only "netted enclosure"', () => {
      const design = makeDesign({
        structures: [structure('net', 'netted_enclosure', 10)],
        enclosureId: 'net',
      });
      render(<PlanView design={design} checkResult={makeCheck([['possum', 'p1']])} />);
      const eyes = screen.getByTestId('legend-effect-eyes').textContent!;
      expect(eyes).toContain('enclosure');
      expect(eyes).not.toContain('netted enclosure');
      const protectedText = screen.getByText(/Protected by an/).textContent!;
      expect(protectedText).toContain('enclosure');
      expect(protectedText).not.toContain('netted enclosure');
    });

    it('shares swatch classes with the Plan_View for structures, house and mesh', () => {
      const design = makeDesign({
        structures: [structure('h', 'house', 10), structure('net', 'netted_enclosure', 14)],
        enclosureId: 'net',
      });
      const { container } = render(<PlanView design={design} checkResult={makeCheck([])} />);
      const swatches = container.querySelectorAll('.plan-view__legend svg.plan-view__swatch');

      const swatchFor = (cls: string) =>
        Array.from(swatches).find((s) => s.querySelector(`.${cls}`))!.querySelector(`.${cls}`)!;

      // House swatch uses the same class as the house on the plan, and is not white.
      const planHouse = within(container as HTMLElement)
        .getAllByTestId('structure')
        .find((g) => g.querySelector('.plan-view__structure--house'))!
        .querySelector('.plan-view__structure--house')!;
      const houseSwatch = swatchFor('plan-view__structure--house');
      expect(houseSwatch.getAttribute('class')).toBe(planHouse.getAttribute('class'));
      const houseFill = houseSwatch.getAttribute('fill');
      expect(houseFill === null || !/^(#fff(fff)?|white)$/i.test(houseFill)).toBe(true);

      // Enclosure swatch uses the same mesh pattern as the plan.
      const planNet = container.querySelector('[data-testid="structure"] .plan-view__structure--netted_enclosure')!;
      const netSwatch = swatchFor('plan-view__structure--netted_enclosure');
      expect(netSwatch.getAttribute('class')).toBe(planNet.getAttribute('class'));
      expect(netSwatch.getAttribute('fill')).toBe('url(#enclosure-mesh)');
      expect(planNet.getAttribute('fill')).toBe('url(#enclosure-mesh)');

      // Protected marker swatch shares the marker class.
      const planMarker = container.querySelector('[data-testid="protected-marker"] circle')!;
      const markerSwatch = swatchFor('plan-view__protected-marker');
      expect(markerSwatch.getAttribute('class')).toBe(planMarker.getAttribute('class'));
    });
  });
});
