// Preservation tests for the panel layout overlap fix (Legend content).
// They count `.plan-view__legend-item` entries and read their test ids and text.
// They do not depend on the Legend wrapper element or on a "Legend" heading.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import fc from 'fast-check';
import { PlanView } from './PlanView';
import { legendEntriesFor } from './legendEntries';
import type { CheckResult, Design, Structure, WarningKind } from '../api/types';

// **Validates: Requirements 3.1, 3.2**

const KNOWN = [
  'house', 'path', 'fence', 'water_tank', 'compost_bin', 'shed', 'patio', 'seating',
  'netted_enclosure', 'shade_house', 'glasshouse',
];
const TYPES = [...KNOWN, 'mystery_thing'];
const KINDS: WarningKind[] = ['pet_toxic', 'pet_unlisted', 'scorch', 'sulk', 'possum', 'crowding'];

const SQUARE = (x: number, y: number, s: number): [number, number][] => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

function makeDesign(types: string[], protectedBed: boolean): Design {
  const structures = types.map(
    (type, i) =>
      ({ id: `s${i}`, name: `s${i}`, type, polygon: SQUARE(10 + (i % 5) * 1.5, 8 + Math.floor(i / 5) * 1.5, 1) }) as unknown as Structure,
  );
  return {
    id: 'd1',
    name: 'Yard',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [30, 0], [30, 20], [0, 20]],
    structures,
    beds: [
      {
        id: 'b1',
        name: 'Bed',
        surface: 'mulch',
        polygon: SQUARE(1, 1, 7),
        ...(protectedBed ? { enclosureId: 's0' } : {}),
      },
    ],
    plantPlacements: [{ id: 'p1', plantId: 'lav', bedId: 'b1', position: [3, 3], spread: 1 }],
  } as unknown as Design;
}

function makeCheck(kinds: WarningKind[], withShadows: boolean): CheckResult {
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
    plants: { lav: { commonName: 'Lavender', botanicalName: 'Lavandula' } },
    location: {},
    ...(withShadows ? { winterShadows: [{ structureId: 's0', polygon: SQUARE(12, 10, 3) }] } : {}),
  } as unknown as CheckResult;
}

const EFFECT_TEXT: Record<string, string> = {
  skull: 'Toxic to a pet',
  bang: 'Warning: check the details',
  wilt: 'Wilting: too much sun',
  ghost: 'Ghostly: too little sun',
  eyes: 'Possum eyes: no enclosure protects this plant',
};

/** Item test ids and texts as the unfixed Legend shows them, in order. */
function expectedItems(types: string[], protectedBed: boolean, kinds: WarningKind[], winter: boolean) {
  const out: Array<{ testid: string | null; text: string }> = [];
  const seen: string[] = [];
  for (const t of types) {
    const key = KNOWN.includes(t) ? t : 'fallback';
    if (!seen.includes(key)) seen.push(key);
  }
  for (const key of seen) out.push({ testid: null, text: key.replace(/_/g, ' ') });
  if (protectedBed) out.push({ testid: null, text: 'Protected by an enclosure' });
  if (winter) out.push({ testid: 'legend-winter-shadow', text: '21 June, around midday' });
  for (const e of legendEntriesFor(kinds.map((kind) => ({ kind })))) {
    out.push({ testid: `legend-effect-${e.effect}`, text: EFFECT_TEXT[e.effect] });
  }
  return out;
}

function legendItems(container: HTMLElement) {
  return Array.from(container.querySelectorAll('.plan-view__legend-item')).map((n) => ({
    testid: n.getAttribute('data-testid'),
    // The label is the last span of the item. Effect items put a glyph span before it.
    text: (n.querySelector(':scope > span:last-child')?.textContent ?? '').trim(),
  }));
}

describe('PlanView Legend preservation', () => {
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      width: 800, height: 600, x: 0, y: 0, top: 0, left: 0, right: 800, bottom: 600, toJSON: () => ({}),
    });
  });
  afterEach(() => vi.restoreAllMocks());

  it('Property 2: Legend items, labels and test ids match the generated plan content', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...TYPES), { maxLength: 12 }),
        fc.boolean(),
        fc.subarray(KINDS),
        fc.boolean(),
        (types, protectedBed, kinds, winter) => {
          // A protected bed needs structure s0 as its enclosure.
          const structTypes = protectedBed && types.length === 0 ? ['netted_enclosure'] : types;
          const { container, unmount } = render(
            <PlanView design={makeDesign(structTypes, protectedBed)} checkResult={makeCheck(kinds, winter)} />,
          );
          try {
            if (winter) fireEvent.click(screen.getByRole('button', { name: 'Winter' }));
            expect(legendItems(container)).toEqual(expectedItems(structTypes, protectedBed, kinds, winter));
          } finally {
            unmount();
          }
        },
      ),
      { numRuns: 40 },
    );
  }, 30000);

  it('Property 2: the Legend is absent when there are no structures, no protected beds, no warnings and Summer', () => {
    const { container } = render(<PlanView design={makeDesign([], false)} checkResult={makeCheck([], true)} />);
    expect(container.querySelectorAll('.plan-view__legend-item')).toHaveLength(0);
    expect(container.querySelector('.plan-view__legend')).toBeNull();
    expect(container.querySelector('[data-testid^="legend-"]')).toBeNull();
  });

  it('Property 2: the Legend is absent without a Check_Result and without structures', () => {
    const { container } = render(<PlanView design={makeDesign([], false)} />);
    expect(container.querySelectorAll('.plan-view__legend-item')).toHaveLength(0);
    expect(container.querySelector('.plan-view__legend')).toBeNull();
  });

  it('shows the winter shadow item only in Winter', () => {
    const { container } = render(<PlanView design={makeDesign(['shed'], false)} checkResult={makeCheck([], true)} />);
    expect(screen.queryByTestId('legend-winter-shadow')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Winter' }));
    expect(screen.getByTestId('legend-winter-shadow').textContent).toContain('21 June, around midday');
    expect(container.querySelectorAll('.plan-view__legend-item')).toHaveLength(2);
  });
});
