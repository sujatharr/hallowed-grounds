import { describe, it } from 'vitest';
import fc from 'fast-check';
import { newDesignId } from './ids.js';
import { validateGetDesign, validateAddBed, validateRemoveItem } from './validator.js';

// Feature: hallowed-grounds-mcp-server, Property 5: Blank or non-string IDs are rejected
// **Validates: Requirements 3.2, 6.5, 6.6**

const NUM_RUNS = 100;

const blankString = fc
  .array(fc.constantFrom('', ' ', '\t', '\n', '\r', '\u00a0', '\u2003'), { maxLength: 20 })
  .map((parts) => parts.join(''));

const nonString = fc.oneof(
  fc.constant(undefined),
  fc.constant(null),
  fc.integer(),
  fc.double(),
  fc.boolean(),
  fc.array(fc.string(), { maxLength: 3 }),
  fc.dictionary(fc.string(), fc.string(), { maxKeys: 3 }),
);

const blankOrNonString = fc.oneof(blankString, nonString);

const validBedFields = {
  name: 'Bed',
  polygon: [
    [0, 0],
    [1, 0],
    [1, 1],
  ],
  surface: 'mulch',
};

describe('Feature: hallowed-grounds-mcp-server, Property 5: Blank or non-string IDs are rejected', () => {
  it('get_design rejects blank or non-string design_id with field design_id', () => {
    fc.assert(
      fc.property(blankOrNonString, (id) => {
        const r = validateGetDesign({ design_id: id });
        return !r.ok && r.error.field === 'design_id';
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('add_bed rejects blank or non-string design_id with field design_id', () => {
    fc.assert(
      fc.property(blankOrNonString, (id) => {
        const r = validateAddBed({ ...validBedFields, design_id: id });
        return !r.ok && r.error.field === 'design_id';
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('remove_item rejects blank or non-string design_id with field design_id', () => {
    fc.assert(
      fc.property(blankOrNonString, (id) => {
        const r = validateRemoveItem({ design_id: id, item_id: 'x' });
        return !r.ok && r.error.field === 'design_id';
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('remove_item rejects blank or non-string item_id with field item_id', () => {
    fc.assert(
      fc.property(blankOrNonString, (itemId) => {
        const r = validateRemoveItem({ design_id: newDesignId(), item_id: itemId });
        return !r.ok && r.error.field === 'item_id';
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
