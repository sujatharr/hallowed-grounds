// Task 13.1 (failing first): Plan_View drawing of edging, trees, keep markers, areas, windows and legend.
// Validates: Requirements 17.1 to 17.11, 16.11, 21.4, 21.12
// These tests are expected to fail until task 13.4 draws these items.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { PlanView } from './PlanView';
import { bed, makeDesign, rect, structure, sx, sy, tree } from './landscapeTestKit';
import type { BedEdging, Design } from '../api/types';

const mountPlan = (design: Design) => render(<PlanView design={design} />);

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Plan_View bed edging (17.1, 17.2)', () => {
  const MATERIALS: Exclude<BedEdging, 'none'>[] = ['steel', 'brick', 'timber', 'stone'];

  it.each(MATERIALS)('draws a light border on the bed polygon for %s edging', (edging) => {
    mountPlan(makeDesign({ beds: [bed('b1', 'Herb Bed', rect(2, 2, 4, 3), { edging })] }));
    const border = within(screen.getByTestId('bed')).getAllByTestId('bed-edging');
    expect(border).toHaveLength(1);
    expect(border[0].getAttribute('data-edging')).toBe(edging);
    expect(border[0].getAttribute('class')).toContain(`plan-view__bed-edging--${edging}`);
  });

  it('gives each edging material its own style class', () => {
    mountPlan(
      makeDesign({
        beds: MATERIALS.map((edging, i) => bed(`b${i}`, `Bed ${edging}`, rect(1 + i * 4, 2, 3, 3), { edging })),
      }),
    );
    const classes = screen.getAllByTestId('bed-edging').map((el) => el.getAttribute('class'));
    expect(new Set(classes).size).toBe(4);
  });

  it.each([['none' as const], [undefined]])('draws the bed border as before when edging is %s', (edging) => {
    const { container } = mountPlan(
      makeDesign({ beds: [bed('b1', 'Herb Bed', rect(2, 2, 4, 3), edging ? { edging } : {})] }),
    );
    expect(screen.queryAllByTestId('bed-edging')).toHaveLength(0);
    const polygon = container.querySelector('[data-testid="bed"] polygon')!;
    expect(polygon.getAttribute('class')).toBe('plan-view__bed plan-view__bed--mulch');
  });
});

describe('Plan_View trees (17.3, 17.4, 17.5)', () => {
  const treeEl = () => screen.getByTestId('tree');

  it('draws a tree as a landscape-plan symbol sized from its canopy', () => {
    mountPlan(makeDesign({ trees: [tree('t1', 'Jacaranda', 'broadleaf', { spread: 6 })] }));
    const el = treeEl();
    expect(el.getAttribute('data-spread-m')).toBe('6');
    for (const part of ['tree-shadow', 'tree-outline', 'tree-canopy', 'tree-sunlit', 'tree-branches', 'tree-highlights']) {
      expect(within(el).getAllByTestId(part).length, part).toBeGreaterThanOrEqual(1);
    }
  });

  it('draws a palm with fronds radiating from the centre', () => {
    mountPlan(makeDesign({ trees: [tree('t1', 'Date Palm', 'palm')] }));
    expect(treeEl().getAttribute('data-tree-kind')).toBe('palm');
    expect(within(treeEl()).getAllByTestId('tree-fronds').length).toBeGreaterThanOrEqual(3);
    expect(within(treeEl()).queryAllByTestId('tree-layers')).toHaveLength(0);
  });

  it('draws a broadleaf with a scalloped round canopy and no fronds or layers', () => {
    mountPlan(makeDesign({ trees: [tree('t1', 'Jacaranda', 'broadleaf')] }));
    expect(treeEl().getAttribute('data-tree-kind')).toBe('broadleaf');
    expect(within(treeEl()).queryAllByTestId('tree-fronds')).toHaveLength(0);
    expect(within(treeEl()).queryAllByTestId('tree-layers')).toHaveLength(0);
  });

  it('draws a conifer with a layered pointed canopy', () => {
    mountPlan(makeDesign({ trees: [tree('t1', 'Bunya Pine', 'conifer')] }));
    expect(treeEl().getAttribute('data-tree-kind')).toBe('conifer');
    expect(within(treeEl()).getAllByTestId('tree-layers').length).toBeGreaterThanOrEqual(2);
    expect(within(treeEl()).queryAllByTestId('tree-fronds')).toHaveLength(0);
  });

  it('shows the name, kind, height and spread in the hover tooltip', () => {
    mountPlan(makeDesign({ trees: [tree('t1', 'Jacaranda', 'broadleaf', { height: 8, spread: 6 })] }));
    const title = treeEl().querySelector('title')!.textContent!;
    expect(title).toContain('Jacaranda');
    expect(title).toContain('broadleaf');
    expect(title).toContain('8 m');
    expect(title).toContain('6 m');
  });

  it('draws no trees for a design without trees', () => {
    mountPlan(makeDesign());
    expect(screen.queryAllByTestId('tree')).toHaveLength(0);
  });
});

describe('Plan_View keep markers (17.6)', () => {
  it('draws a keep marker with the text alternative "keep" on each kept item kind', () => {
    mountPlan(
      makeDesign({
        structures: [
          structure('s1', 'Old Shed', 'shed', rect(1, 6, 3, 3), { keep: true }),
          structure('s2', 'Tank', 'water_tank', rect(6, 6, 2, 2)),
        ],
        beds: [bed('b1', 'Kept Bed', rect(10, 2, 3, 3), { keep: true }), bed('b2', 'Other Bed', rect(14, 2, 3, 3))],
        plantPlacements: [
          { id: 'p1', plantId: 'lav', bedId: 'b1', position: [11, 3], spread: 1, keep: true },
          { id: 'p2', plantId: 'lav', bedId: 'b2', position: [15, 3], spread: 1 },
        ],
        trees: [tree('t1', 'Old Gum', 'broadleaf', { keep: true }), tree('t2', 'New Gum', 'broadleaf', { position: [5, 2] })],
      }),
    );
    const markers = screen.getAllByTestId('keep-marker');
    expect(markers).toHaveLength(4); // shed, bed, plant, tree
    for (const m of markers) {
      expect(m.getAttribute('role')).toBe('img');
      expect(m.getAttribute('aria-label')).toBe('keep');
    }
    // Each marker sits on its own item.
    expect(within(screen.getAllByTestId('structure')[0]).getAllByTestId('keep-marker')).toHaveLength(1);
    expect(within(screen.getAllByTestId('structure')[1]).queryAllByTestId('keep-marker')).toHaveLength(0);
    expect(within(screen.getAllByTestId('bed')[0]).getAllByTestId('keep-marker')).toHaveLength(1);
    expect(within(screen.getAllByTestId('bed')[1]).queryAllByTestId('keep-marker')).toHaveLength(0);
    expect(within(screen.getAllByTestId('plant')[0]).getAllByTestId('keep-marker')).toHaveLength(1);
    expect(within(screen.getAllByTestId('tree')[0]).getAllByTestId('keep-marker')).toHaveLength(1);
  });

  it('draws no keep marker when nothing is kept', () => {
    mountPlan(makeDesign({ structures: [structure('s1', 'Shed', 'shed', rect(1, 6, 3, 3))] }));
    expect(screen.queryAllByTestId('keep-marker')).toHaveLength(0);
  });
});

describe('Plan_View areas (17.7, 21.12)', () => {
  const area = { id: 'a1', name: 'Play Zone', x: 10, y: 1, width: 6, depth: 4 };

  it('draws an area as a faint zone', () => {
    mountPlan(makeDesign({ areas: [area] }));
    const el = screen.getByTestId('area');
    expect(el.getAttribute('aria-label')).toBe('Play Zone');
    expect(el.querySelector('.plan-view__area')).not.toBeNull();
  });

  it('draws the area label at the bottom-left inside corner, in the label layer', () => {
    mountPlan(makeDesign({ areas: [area] }));
    const label = screen.getByTestId('area-label');
    expect(label.textContent).toBe('Play Zone');
    expect(screen.getByTestId('label-layer').contains(label)).toBe(true);
    // Bottom-left of the area on the page is plan (10, 1); "inside" is to the right and up the page.
    const x = Number(label.getAttribute('x'));
    const y = Number(label.getAttribute('y'));
    expect(x).toBeGreaterThanOrEqual(sx(10));
    expect(x).toBeLessThanOrEqual(sx(10) + 12);
    expect(y).toBeLessThanOrEqual(sy(1));
    expect(y).toBeGreaterThanOrEqual(sy(1) - 20);
  });

  it('draws a structure label at its top-left corner and an area label at its own corner', () => {
    const { container } = mountPlan(
      makeDesign({
        structures: [structure('s1', 'Tool Shed', 'shed', rect(10, 1, 6, 4))],
        areas: [area],
      }),
    );
    const structureLabel = container.querySelector('.plan-view__structure-name')!;
    const areaLabel = screen.getByTestId('area-label');
    // Same box, different corners: the structure label is near the top (small y), the area label near the bottom.
    expect(Number(structureLabel.getAttribute('y'))).toBeLessThan(sy(3));
    expect(Number(areaLabel.getAttribute('y'))).toBeGreaterThan(sy(3));
  });

  it('draws no area for a design without areas', () => {
    mountPlan(makeDesign());
    expect(screen.queryAllByTestId('area')).toHaveLength(0);
    expect(screen.queryAllByTestId('area-label')).toHaveLength(0);
  });
});

describe('Plan_View windows (17.8)', () => {
  it('draws a small blue mark with the name and facing in a tooltip', () => {
    mountPlan(
      makeDesign({
        structures: [structure('h1', 'Home', 'house', rect(4, 5, 8, 4))],
        windows: [{ id: 'w1', name: 'Kitchen Window', structureId: 'h1', position: [6, 5], facing: 'south' }],
      }),
    );
    const el = screen.getByTestId('window');
    expect(el.querySelector('.plan-view__window-mark')).not.toBeNull();
    const title = el.querySelector('title')!.textContent!;
    expect(title).toContain('Kitchen Window');
    expect(title).toContain('south');
  });

  it('draws no window for a design without windows', () => {
    mountPlan(makeDesign({ structures: [structure('h1', 'Home', 'house', rect(4, 5, 8, 4))] }));
    expect(screen.queryAllByTestId('window')).toHaveLength(0);
  });
});

describe('Plan_View legend (17.9)', () => {
  const legendTexts = (c: HTMLElement) =>
    Array.from(c.querySelectorAll('.plan-view__legend-item')).map((el) => el.textContent ?? '');

  it('lists each new structure style present', () => {
    const { container } = mountPlan(
      makeDesign({
        structures: [
          structure('s1', 'Pool', 'pool', rect(1, 1, 3, 2)),
          structure('s2', 'Pool Fence', 'pool_fence', rect(0.5, 0.5, 4, 3)),
          structure('s3', 'Garage', 'garage', rect(6, 1, 3, 3)),
          structure('s4', 'Deck', 'deck', rect(10, 1, 3, 3)),
          structure('s5', 'Gazebo', 'gazebo', rect(14, 1, 2, 2)),
          structure('s6', 'Pergola', 'louvred_roof', rect(1, 6, 3, 3)),
          structure('s7', 'Lawn', 'lawn', rect(6, 6, 3, 3)),
        ],
      }),
    );
    const texts = legendTexts(container);
    for (const label of ['pool', 'pool fence', 'garage', 'deck', 'gazebo', 'louvred roof', 'lawn']) {
      expect(texts, label).toContain(label);
    }
    expect(texts).not.toContain('fallback');
  });

  it('lists the keep marker, each edging and each tree kind present', () => {
    mountPlan(
      makeDesign({
        beds: [
          bed('b1', 'Steel Bed', rect(1, 1, 3, 3), { edging: 'steel', keep: true }),
          bed('b2', 'Brick Bed', rect(5, 1, 3, 3), { edging: 'brick' }),
        ],
        trees: [tree('t1', 'Date Palm', 'palm'), tree('t2', 'Pine', 'conifer', { position: [12, 3] })],
      }),
    );
    expect(screen.getByTestId('legend-keep')).toBeTruthy();
    expect(screen.getByTestId('legend-edging-steel')).toBeTruthy();
    expect(screen.getByTestId('legend-edging-brick')).toBeTruthy();
    expect(screen.queryByTestId('legend-edging-timber')).toBeNull();
    expect(screen.getByTestId('legend-tree-palm')).toBeTruthy();
    expect(screen.getByTestId('legend-tree-conifer')).toBeTruthy();
    expect(screen.queryByTestId('legend-tree-broadleaf')).toBeNull();
  });

  it('adds none of the new entries for a design without the new items', () => {
    mountPlan(makeDesign({ beds: [bed('b1', 'Bed', rect(1, 1, 3, 3))] }));
    for (const id of ['legend-keep', 'legend-edging-steel', 'legend-tree-palm']) {
      expect(screen.queryByTestId(id), id).toBeNull();
    }
  });
});

describe('Plan_View redraw on Design change (17.10)', () => {
  it('redraws trees, areas, windows, edging and keep markers from the new design', () => {
    const house = structure('h1', 'Home', 'house', rect(4, 5, 8, 4));
    const first = makeDesign({
      structures: [house],
      beds: [bed('b1', 'Herb Bed', rect(1, 1, 3, 3), { edging: 'steel', keep: true })],
      trees: [tree('t1', 'Jacaranda', 'broadleaf')],
      areas: [{ id: 'a1', name: 'Play Zone', x: 10, y: 1, width: 4, depth: 3 }],
      windows: [{ id: 'w1', name: 'Kitchen Window', structureId: 'h1', position: [6, 5], facing: 'south' }],
    });
    const second = makeDesign({
      structures: [house],
      beds: [bed('b1', 'Herb Bed', rect(1, 1, 3, 3))],
      trees: [tree('t1', 'Jacaranda', 'broadleaf'), tree('t2', 'Date Palm', 'palm', { position: [3, 8] })],
    });
    const { rerender } = mountPlan(first);
    expect(screen.getAllByTestId('tree')).toHaveLength(1);
    expect(screen.getAllByTestId('area')).toHaveLength(1);
    expect(screen.getAllByTestId('window')).toHaveLength(1);
    expect(screen.getAllByTestId('bed-edging')).toHaveLength(1);
    expect(screen.getAllByTestId('keep-marker')).toHaveLength(1);

    rerender(<PlanView design={second} />);
    expect(screen.getAllByTestId('tree')).toHaveLength(2);
    expect(screen.queryAllByTestId('area')).toHaveLength(0);
    expect(screen.queryAllByTestId('window')).toHaveLength(0);
    expect(screen.queryAllByTestId('bed-edging')).toHaveLength(0);
    expect(screen.queryAllByTestId('keep-marker')).toHaveLength(0);
  });
});
