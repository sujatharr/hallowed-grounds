// Task 13.1 (failing first): Plan_View drawing of the new structures.
// Validates: Requirements 6.1, 6.2, 6.3, 16.1 to 16.15, 21.4, 21.5, 21.6, 21.12
// These tests are expected to fail until tasks 13.2 and 13.3 draw the new structures.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { PlanView } from './PlanView';
import { bed, makeDesign, rect, structure, sx, sy, tree } from './landscapeTestKit';
import type { Design, Structure } from '../api/types';

function mountPlan(design: Design) {
  return render(<PlanView design={design} />);
}

/** The structure group with this name. */
function groupOf(container: HTMLElement, name: string): Element {
  const el = container.querySelector(`[data-testid="structure"][aria-label="${name}"]`);
  expect(el, `structure group "${name}"`).not.toBeNull();
  return el!;
}

const ids = (el: Element, testId: string) => el.querySelectorAll(`[data-testid="${testId}"]`);

function textureFills(el: Element): (string | null)[] {
  return Array.from(ids(el, 'structure-texture')).map((t) => t.getAttribute('fill'));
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

describe('Plan_View pool and pool fence (16.2, 16.3)', () => {
  it('draws a pool as water with a coping edge and ripple lines', () => {
    const { container } = mountPlan(
      makeDesign({ structures: [structure('s1', 'Pool', 'pool', rect(4, 2, 6, 3))] }),
    );
    const pool = groupOf(container, 'Pool');
    expect(ids(pool, 'pool-water')).toHaveLength(1);
    expect(ids(pool, 'pool-coping')).toHaveLength(1);
    expect(ids(pool, 'pool-ripples').length).toBeGreaterThanOrEqual(1);
  });

  it('draws a pool fence as a dashed railing line and marks the gate', () => {
    const fence = structure('s2', 'Pool Fence', 'pool_fence', rect(3, 1, 8, 5), { gate: [3, 3] });
    const { container } = mountPlan(makeDesign({ structures: [fence] }));
    const el = groupOf(container, 'Pool Fence');
    const railing = ids(el, 'fence-railing');
    expect(railing).toHaveLength(1);
    expect(railing[0].getAttribute('data-dashed')).toBe('true');
    expect(ids(el, 'gate')).toHaveLength(1);
  });

  it('draws no gate mark when the pool fence has no gate', () => {
    const { container } = mountPlan(
      makeDesign({ structures: [structure('s2', 'Pool Fence', 'pool_fence', rect(3, 1, 8, 5))] }),
    );
    expect(ids(groupOf(container, 'Pool Fence'), 'gate')).toHaveLength(0);
    expect(screen.queryAllByTestId('gate')).toHaveLength(0);
  });
});

describe('Plan_View textured structures (16.4, 16.5, 16.10)', () => {
  it('draws a garage with the house roof hatch, in a style class different from the house', () => {
    const { container } = mountPlan(
      makeDesign({
        structures: [
          structure('s1', 'Home', 'house', rect(1, 5, 5, 4)),
          structure('s2', 'Garage', 'garage', rect(8, 5, 4, 4)),
        ],
      }),
    );
    const garage = groupOf(container, 'Garage');
    const house = groupOf(container, 'Home');
    expect(textureFills(garage)).toEqual(['url(#texture-roof)']);
    expect(textureFills(house)).toEqual(['url(#texture-roof)']);
    expect(garage.querySelector('.plan-view__structure--garage')).not.toBeNull();
    expect(garage.querySelector('.plan-view__structure--house')).toBeNull();
  });

  it('draws a patio with a paving grid and a deck with timber boards', () => {
    const { container } = mountPlan(
      makeDesign({
        structures: [
          structure('s1', 'Patio', 'patio', rect(1, 1, 4, 3)),
          structure('s2', 'Deck', 'deck', rect(7, 1, 4, 3)),
        ],
      }),
    );
    expect(textureFills(groupOf(container, 'Patio'))).toEqual(['url(#texture-paving)']);
    expect(textureFills(groupOf(container, 'Deck'))).toEqual(['url(#texture-timber)']);
    expect(container.querySelector('pattern#texture-timber')).not.toBeNull();
  });

  it('draws a lawn with a fine grass texture', () => {
    const { container } = mountPlan(
      makeDesign({ structures: [structure('s1', 'Front Lawn', 'lawn', rect(1, 1, 8, 6))] }),
    );
    expect(textureFills(groupOf(container, 'Front Lawn'))).toEqual(['url(#texture-lawn)']);
  });
});

describe('Plan_View gazebo and louvred roof (16.6, 16.7, 16.8, 21.5)', () => {
  it('draws a gazebo as a roof outline with a post mark at each polygon corner', () => {
    const { container } = mountPlan(
      makeDesign({ structures: [structure('s1', 'Gazebo', 'gazebo', rect(5, 3, 3, 3))] }),
    );
    const el = groupOf(container, 'Gazebo');
    expect(el.querySelector('.plan-view__structure--gazebo')).not.toBeNull();
    expect(ids(el, 'gazebo-post')).toHaveLength(4);
  });

  it('draws slats across a closed louvred roof', () => {
    const { container } = mountPlan(
      makeDesign({
        structures: [structure('s1', 'Pergola', 'louvred_roof', rect(5, 3, 4, 3), { louvreState: 'closed' })],
      }),
    );
    const el = groupOf(container, 'Pergola');
    expect(ids(el, 'louvre-slats').length).toBeGreaterThanOrEqual(1);
    expect(el.querySelector('.plan-view__structure--louvred_roof')).not.toBeNull();
  });

  it.each([['open' as const], [undefined]])('draws the outline only when the roof state is %s', (state) => {
    const { container } = mountPlan(
      makeDesign({
        structures: [
          structure('s1', 'Pergola', 'louvred_roof', rect(5, 3, 4, 3), state ? { louvreState: state } : {}),
        ],
      }),
    );
    const el = groupOf(container, 'Pergola');
    expect(ids(el, 'louvre-slats')).toHaveLength(0);
    expect(el.querySelector('.plan-view__structure--louvred_roof')).not.toBeNull();
  });
});

describe('Plan_View path materials (16.9)', () => {
  const pathWith = (material?: Structure['material']) =>
    makeDesign({
      structures: [structure('s1', 'Walk', 'path', rect(2, 2, 8, 1.2), material ? { material } : {})],
    });

  it('draws pavers as a paving grid', () => {
    const { container } = mountPlan(pathWith('pavers'));
    expect(textureFills(groupOf(container, 'Walk'))).toEqual(['url(#texture-paving)']);
  });

  it('keeps the paving grid for a path with no material, as today', () => {
    const { container } = mountPlan(pathWith(undefined));
    expect(textureFills(groupOf(container, 'Walk'))).toEqual(['url(#texture-paving)']);
  });

  it('draws gravel as stipple', () => {
    const { container } = mountPlan(pathWith('gravel'));
    expect(textureFills(groupOf(container, 'Walk'))).toEqual(['url(#texture-gravel)']);
    expect(container.querySelector('pattern#texture-gravel')).not.toBeNull();
  });

  it('draws stepping stones as separate rounded stones', () => {
    const { container } = mountPlan(pathWith('stepping_stones'));
    const el = groupOf(container, 'Walk');
    expect(ids(el, 'path-stone').length).toBeGreaterThanOrEqual(2);
    expect(textureFills(el)).toEqual([]);
  });

  it('draws concrete as plain fill with fine joints', () => {
    const { container } = mountPlan(pathWith('concrete'));
    const el = groupOf(container, 'Walk');
    expect(ids(el, 'path-joints').length).toBeGreaterThanOrEqual(1);
    expect(textureFills(el)).toEqual([]);
  });
});

describe('Plan_View ground and layer order (16.11, 21.6)', () => {
  it('draws the lot ground with the grass texture when there is no lawn', () => {
    mountPlan(makeDesign({ beds: [bed('b1', 'Bed', rect(1, 1, 3, 3))] }));
    expect(screen.getAllByTestId('texture-lawn')).toHaveLength(1);
  });

  it('draws the ground plain when a lawn exists', () => {
    mountPlan(
      makeDesign({ structures: [structure('s1', 'Front Lawn', 'lawn', rect(1, 1, 8, 6))] }),
    );
    expect(screen.queryAllByTestId('texture-lawn')).toHaveLength(0);
  });

  it('draws the ground textured again when the lawn is removed', () => {
    const withLawn = makeDesign({ structures: [structure('s1', 'Front Lawn', 'lawn', rect(1, 1, 8, 6))] });
    const { rerender } = mountPlan(withLawn);
    expect(screen.queryAllByTestId('texture-lawn')).toHaveLength(0);
    rerender(<PlanView design={makeDesign()} />);
    expect(screen.getAllByTestId('texture-lawn')).toHaveLength(1);
  });

  it('draws layers in order: ground, lawns, areas, beds, pool and fence, patio/deck/path, louvred roof, other structures, trees, enclosures, markers', () => {
    const design = makeDesign({
      structures: [
        // Listed in the wrong order on purpose so the draw order cannot come from the list order.
        structure('e1', 'Net House', 'netted_enclosure', rect(14, 1, 4, 4)),
        structure('sh', 'Shed', 'shed', rect(14, 6, 2, 2)),
        structure('lr', 'Pergola', 'louvred_roof', rect(10, 6, 3, 3), { louvreState: 'closed' }),
        structure('pa', 'Patio', 'patio', rect(8, 1, 3, 3)),
        structure('dk', 'Deck', 'deck', rect(1, 7, 3, 2)),
        structure('pt', 'Walk', 'path', rect(5, 7, 4, 1)),
        structure('pf', 'Pool Fence', 'pool_fence', rect(1, 1, 6, 5)),
        structure('pl', 'Pool', 'pool', rect(2, 2, 4, 3)),
        structure('lw', 'Front Lawn', 'lawn', rect(0, 0, 3, 3)),
      ],
      beds: [bed('b1', 'Herb Bed', rect(15, 2, 2, 2), { enclosureId: 'e1' })],
      areas: [{ id: 'a1', name: 'Play Zone', x: 6, y: 6, width: 3, depth: 3 }],
      trees: [tree('t1', 'Jacaranda', 'broadleaf')],
    });
    const { container } = mountPlan(design);
    const one = (selector: string): Element => {
      const el = container.querySelector(selector);
      expect(el, selector).not.toBeNull();
      return el!;
    };
    const named = (name: string) => `[data-testid="structure"][aria-label="${name}"]`;
    const tiers: Element[][] = [
      [one('.plan-view__lot')],
      [one(named('Front Lawn'))],
      [one('[data-testid="area"]')],
      [one('[data-testid="bed"]')],
      [one(named('Pool')), one(named('Pool Fence'))],
      [one(named('Patio')), one(named('Deck')), one(named('Walk'))],
      [one(named('Pergola'))],
      [one(named('Shed'))],
      [one('[data-testid="tree"]')],
      [one(named('Net House'))],
      [one('[data-testid="protected-marker"]')],
    ];
    for (let i = 0; i < tiers.length - 1; i++) {
      for (const a of tiers[i]) {
        for (const b of tiers[i + 1]) {
          const follows = Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
          expect(follows, `tier ${i} before tier ${i + 1}`).toBe(true);
        }
      }
    }
  });
});

describe('Plan_View structure labels and tooltips (16.1, 16.12, 16.13, 21.12)', () => {
  it('wraps every new structure in a structure group', () => {
    mountPlan(
      makeDesign({
        structures: [
          structure('s1', 'Pool', 'pool', rect(1, 1, 3, 2)),
          structure('s2', 'Garage', 'garage', rect(6, 1, 3, 3)),
          structure('s3', 'Deck', 'deck', rect(10, 1, 3, 3)),
          structure('s4', 'Gazebo', 'gazebo', rect(14, 1, 2, 2)),
          structure('s5', 'Pergola', 'louvred_roof', rect(1, 6, 3, 3)),
          structure('s6', 'Lawn', 'lawn', rect(6, 6, 3, 3)),
          structure('s7', 'Pool Fence', 'pool_fence', rect(10, 6, 4, 3)),
        ],
      }),
    );
    expect(screen.getAllByTestId('structure')).toHaveLength(7);
  });

  it('draws the structure name at the top-left inside corner of its bounding box', () => {
    const { container } = mountPlan(
      makeDesign({ structures: [structure('s1', 'Tool Shed', 'shed', rect(2, 3, 6, 4))] }),
    );
    const label = container.querySelector('[data-testid="label-layer"] .plan-view__structure-name')!;
    expect(label.textContent).toBe('Tool Shed');
    // Top-left of the box on the page is plan (2, 7).
    const x = Number(label.getAttribute('x'));
    const y = Number(label.getAttribute('y'));
    expect(x).toBeGreaterThanOrEqual(sx(2));
    expect(x).toBeLessThanOrEqual(sx(2) + 12);
    expect(y).toBeGreaterThanOrEqual(sy(7));
    expect(y).toBeLessThanOrEqual(sy(7) + 20);
  });

  it.each([
    ['pool', 'Pool (pool), height 0 m'],
    ['pool_fence', 'Pool (pool_fence), height 1.2 m'],
    ['garage', 'Pool (garage), height 3 m'],
    ['deck', 'Pool (deck), height 0.3 m'],
    ['gazebo', 'Pool (gazebo), height 2.7 m'],
    ['louvred_roof', 'Pool (louvred_roof), height 2.7 m'],
    ['lawn', 'Pool (lawn), height 0 m'],
  ] as const)('shows a hover tooltip with name, type and height for %s', (type, text) => {
    mountPlan(makeDesign({ structures: [structure('s1', 'Pool', type, rect(2, 2, 4, 3))] }));
    expect(screen.getByText(text)).toBeTruthy();
  });

  it('uses an explicit height in the tooltip', () => {
    mountPlan(makeDesign({ structures: [structure('s1', 'Tall Gazebo', 'gazebo', rect(2, 2, 3, 3), { height: 3.4 })] }));
    expect(screen.getByText('Tall Gazebo (gazebo), height 3.4 m')).toBeTruthy();
  });
});

describe('Plan_View fallback for bad structures (16.15)', () => {
  it('draws a neutral fallback for an unknown type and still draws the other elements', () => {
    const design = makeDesign({
      structures: [
        structure('s1', 'Mystery', 'swimming_pool' as Structure['type'], rect(2, 2, 3, 3)),
        structure('s2', 'Garage', 'garage', rect(8, 2, 3, 3)),
      ],
      beds: [bed('b1', 'Herb Bed', rect(14, 2, 3, 3))],
    });
    const { container } = mountPlan(design);
    expect(groupOf(container, 'Mystery').querySelector('.plan-view__structure--fallback')).not.toBeNull();
    expect(groupOf(container, 'Garage')).toBeTruthy();
    expect(screen.getAllByTestId('bed')).toHaveLength(1);
  });

  it('skips a structure with fewer than 3 points and draws the rest', () => {
    const design = makeDesign({
      structures: [
        structure('s1', 'Thin Pool', 'pool', [[2, 2], [4, 2]]),
        structure('s2', 'Pool', 'pool', rect(8, 2, 3, 3)),
      ],
      beds: [bed('b1', 'Herb Bed', rect(14, 2, 3, 3))],
    });
    const { container } = mountPlan(design);
    expect(container.querySelector('[data-testid="structure"][aria-label="Thin Pool"]')).toBeNull();
    expect(groupOf(container, 'Pool')).toBeTruthy();
    expect(screen.getAllByTestId('bed')).toHaveLength(1);
  });
});
