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
  // Feature: haunted-ui, Property 8: label fitting is deterministic, prefers full over shortened over hidden correctly, and never lengthens
  // **Validates: Requirements 11.2, 11.3, 11.4, 11.7, 11.8**
  it('is deterministic, orders full/shortened/hidden correctly, and never lengthens', () => {
    fc.assert(
      fc.property(inputArb, (input) => {
        const a = fitLabel(input);
        const b = fitLabel({ ...input, itemSizePx: { ...input.itemSizePx } });
        expect(b).toEqual(a);

        const { fullLabel, itemSizePx, charWidthPx } = input;
        const tallEnough = itemSizePx.height >= charWidthPx * 2;
        const maxChars = Math.floor(itemSizePx.width / charWidthPx);

        if (tallEnough && fullLabel.length <= maxChars) {
          expect(a).toEqual({ text: fullLabel, fit: 'full' });
        } else if (a.fit === 'shortened') {
          expect(tallEnough).toBe(true);
          expect(a.text.length * charWidthPx).toBeLessThanOrEqual(itemSizePx.width);
          expect(a.text.length).toBeLessThanOrEqual(fullLabel.length);
        } else {
          expect(a.fit).toBe('hidden');
          expect(a.text).toBe('');
        }

        expect(a.text.length).toBeLessThanOrEqual(fullLabel.length);
      }),
      { numRuns: 100 },
    );
  });
});
