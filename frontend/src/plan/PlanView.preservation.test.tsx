// Preservation tests (landscape-elements task 1.3): written against the CURRENT code,
// before any production change. They must keep passing for designs with none of the new items.
// Validates: Requirements 21.8, 21.10
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import * as fc from 'fast-check';
import { PlanView } from './PlanView';
import { DEFAULT_HEIGHTS, resolveHeight } from './structureHeight';
import type { Bed, Design, Structure } from '../api/types';

const EXISTING_TYPES = [
  'house',
  'shed',
  'fence',
  'glasshouse',
  'shade_house',
  'netted_enclosure',
  'water_tank',
  'compost_bin',
  'seating',
  'patio',
  'path',
] as const;

const poly = (x: number, y: number): [number, number][] => [
  [x, y],
  [x + 1.5, y],
  [x + 1.5, y + 1.5],
  [x, y + 1.5],
];

function legacyDesign(): Design {
  const structures: Structure[] = EXISTING_TYPES.map((type, i) => ({
    id: `s${i}`,
    name: `Item ${i}`,
    type,
    polygon: poly(0.5 + (i % 6) * 3, i < 6 ? 1 : 4),
  }));
  const beds: Bed[] = [
    { id: 'b1', name: 'Plain Bed', surface: 'mulch', polygon: poly(1, 7) },
    { id: 'b2', name: 'Safe Bed', surface: 'gravel', polygon: poly(5, 7), enclosureId: 's3' },
  ];
  return {
    id: 'd1',
    name: 'Legacy Yard',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [
      [0, 0],
      [20, 0],
      [20, 10],
      [0, 10],
    ],
    structures,
    beds,
    plantPlacements: [],
  };
}

describe('PlanView preservation (designs with none of the new items)', () => {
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

  it('draws the same elements as today for a legacy design', () => {
    const { container } = render(<PlanView design={legacyDesign()} />);

    expect(screen.getAllByTestId('structure')).toHaveLength(11);
    expect(screen.getAllByTestId('bed')).toHaveLength(2);
    expect(screen.getAllByTestId('protected-marker')).toHaveLength(1);
    expect(screen.queryAllByTestId('plant')).toHaveLength(0);
    expect(screen.getAllByTestId('texture-lawn')).toHaveLength(1);
    expect(screen.getAllByTestId('texture-bed')).toHaveLength(1); // mulch beds only
    expect(screen.getAllByTestId('scale-bar')).toHaveLength(1);
    expect(screen.getAllByTestId('compass-arrow')).toHaveLength(1);

    // None of the new item kinds exist today.
    for (const id of ['tree', 'area', 'window', 'gate', 'keep-marker', 'louvre-pill']) {
      expect(screen.queryAllByTestId(id), id).toHaveLength(0);
    }

    // One style group per existing type group, as today.
    const groups = screen
      .getAllByTestId('structure')
      .map((el) => el.getAttribute('data-style-group'))
      .sort();
    expect(new Set(groups)).toEqual(
      new Set(['house', 'fence', 'enclosure', 'labelled', 'path', 'patio'].filter((g) => groups.includes(g))),
    );
    expect(container.querySelector('.plan-view__legend')).not.toBeNull();
  });

  it('shows hover tooltips for existing types with today\'s heights', () => {
    render(<PlanView design={legacyDesign()} />);
    expect(screen.getByText('Item 0 (house), height 5 m')).toBeTruthy();
    expect(screen.getByText('Item 1 (shed), height 2.5 m')).toBeTruthy();
    expect(screen.getByText('Item 2 (fence), height 1.8 m')).toBeTruthy();
  });

  it('draws the same structure elements on re-render of an identical design', () => {
    const { container, rerender } = render(<PlanView design={legacyDesign()} />);
    const before = container.querySelectorAll('[data-testid]').length;
    rerender(<PlanView design={legacyDesign()} />);
    expect(container.querySelectorAll('[data-testid]').length).toBe(before);
  });
});

describe('frontend structure heights preservation', () => {
  const expected: Record<string, number> = {
    house: 5,
    shed: 2.5,
    fence: 1.8,
    glasshouse: 2.5,
    shade_house: 2.5,
    netted_enclosure: 2,
    water_tank: 2,
    compost_bin: 1,
    seating: 0.5,
    patio: 0,
    path: 0,
  };

  it('DEFAULT_HEIGHTS keeps the eleven existing entries', () => {
    for (const [type, h] of Object.entries(expected)) {
      expect(DEFAULT_HEIGHTS[type], type).toBe(h);
    }
  });

  it('resolveHeight returns today\'s values for the eleven existing types', () => {
    for (const [type, h] of Object.entries(expected)) {
      expect(resolveHeight({ type }), type).toBe(h);
    }
  });

  it('resolveHeight returns 0 for an unknown type and honours explicit heights', () => {
    expect(resolveHeight({ type: 'not_a_type' })).toBe(0);
    expect(resolveHeight({ type: 'not_a_type', height: 4 })).toBe(4);
  });

  it('property: explicit height always wins; absent height gives the table value', () => {
    // Feature: landscape-elements, Property 15: existing heights are unchanged
    fc.assert(
      fc.property(
        fc.constantFrom(...EXISTING_TYPES),
        fc.option(fc.double({ min: 0, max: 40, noNaN: true }), { nil: undefined }),
        (type, height) => {
          const got = resolveHeight({ type, height });
          expect(got).toBe(height !== undefined ? height : expected[type]);
        },
      ),
      { numRuns: 20 },
    );
  });
});
