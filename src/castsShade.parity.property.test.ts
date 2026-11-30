import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { castsShade, type LouvreState, type StructureType } from './types.js';

// Feature: landscape-elements, Property 19: Root and frontend shade predicates agree
// **Validates: Requirements 13.10 to 13.13**
//
// Parity by identical table: the same EXPECTED table is asserted here and in
// frontend/src/plan/castsShade.parity.property.test.ts. The frontend never imports
// from outside frontend/, and a cross-package import breaks this package's NodeNext
// typecheck. If either predicate changes, update both tables.
type State = LouvreState | undefined;
const STATES: readonly State[] = ['open', 'closed', undefined];

const EXPECTED: ReadonlyArray<readonly [StructureType, boolean, boolean, boolean]> = [
  // type, open, closed, absent
  ['house', true, true, true],
  ['shed', true, true, true],
  ['fence', true, true, true],
  ['water_tank', true, true, true],
  ['compost_bin', true, true, true],
  ['patio', true, true, true],
  ['path', true, true, true],
  ['seating', true, true, true],
  ['garage', true, true, true],
  ['gazebo', true, true, true],
  ['netted_enclosure', false, false, false],
  ['shade_house', false, false, false],
  ['glasshouse', false, false, false],
  ['pool', false, false, false],
  ['pool_fence', false, false, false],
  ['deck', false, false, false],
  ['lawn', false, false, false],
  ['louvred_roof', false, true, false],
];

function expectedFor(row: (typeof EXPECTED)[number], state: State): boolean {
  return state === 'open' ? row[1] : state === 'closed' ? row[2] : row[3];
}

describe('Property 19: castsShade parity table (root)', () => {
  it('table covers all 18 types', () => {
    expect(new Set(EXPECTED.map((r) => r[0])).size).toBe(18);
  });

  it('every type x state matches the shared table (exhaustive)', () => {
    for (const row of EXPECTED) {
      for (const state of STATES) {
        const structure = state === undefined ? { type: row[0] } : { type: row[0], louvreState: state };
        expect(castsShade(structure), `${row[0]} / ${String(state)}`).toBe(expectedFor(row, state));
      }
    }
  });

  it('sampled type x state pairs match the shared table', () => {
    fc.assert(
      fc.property(fc.constantFrom(...EXPECTED), fc.constantFrom(...STATES), (row, state) => {
        const structure = state === undefined ? { type: row[0] } : { type: row[0], louvreState: state };
        return castsShade(structure) === expectedFor(row, state);
      }),
      { numRuns: 20 },
    );
  });
});
