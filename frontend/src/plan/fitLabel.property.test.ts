import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { fitLabel, type LabelFitInput } from './labelFitter';

const inputArb = fc.record({
  fullLabel: fc.string({ minLength: 1, maxLength: 60 }),
  itemSizePx: fc.record({
    width: fc.integer({ min: 0, max: 600 }),
    height: fc.integer({ min: 0, max: 200 }),
  }),
  charWidthPx: fc.integer({ min: 1, max: 20 }),
}) as fc.Arbitrary<LabelFitInput>;

describe('fitLabel properties', () => {
  // Feature: haunted-ui, Property 8: label fitting is deterministic, prefers full over outside over hidden correctly, and never returns text
  // **Validates: Requirements 11.2, 11.3, 11.4, 11.7, 11.8**
  it('is deterministic, orders full/outside/hidden correctly, and never returns text', () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const a = fitLabel(input);
        const b = fitLabel({ ...input, itemSizePx: { ...input.itemSizePx } });
        expect(b).toEqual(a);

        const { fullLabel, itemSizePx, charWidthPx } = input;
        const tallEnough = itemSizePx.height >= charWidthPx * 2;
        const maxChars = Math.floor(itemSizePx.width / charWidthPx);

        if (itemSizePx.width <= 0 || itemSizePx.height <= 0) {
          expect(a).toEqual({ fit: 'hidden' });
        } else if (tallEnough && fullLabel.length <= maxChars) {
          expect(a).toEqual({ fit: 'full' });
        } else {
          expect(a).toEqual({ fit: 'outside' });
        }
      }),
      { numRuns: 100 },
    );
  });
});
