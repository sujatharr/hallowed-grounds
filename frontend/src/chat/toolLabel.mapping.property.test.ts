import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { toolLabel } from './toolLabel';

const EXPECTED: Record<string, string> = {
  get_design: 'Looked at the design',
  create_design: 'Created a design',
  add_bed: 'Added a bed',
  set_pets: 'Updated the pets',
  add_structure: 'Added a structure',
  remove_item: 'Removed an item',
  suggest_plants: 'Found plants',
  place_plant: 'Placed a plant',
  check_design: 'Checked the design',
  list_designs: 'Listed designs',
};
const NAMES = Object.keys(EXPECTED);

describe('toolLabel mapping', () => {
  // Feature: haunted-ui, Property 25: toolLabel maps registered tools to their label and everything else to the fallback
  // **Validates: Requirements 28.1, 28.2, 28.3**
  it('maps registered tools to their label and everything else to the fallback', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.constantFrom(...NAMES),
          fc.string(),
          fc.constantFrom('', 'constructor', '__proto__', 'toString', 'hasOwnProperty', 'GET_DESIGN', ' add_bed'),
        ),
        (name) => {
          const expected = Object.prototype.hasOwnProperty.call(EXPECTED, name)
            ? EXPECTED[name]
            : 'Used a tool';
          expect(toolLabel(name)).toBe(expected);
        },
      ),
      { numRuns: 100 },
    );
  });
});
