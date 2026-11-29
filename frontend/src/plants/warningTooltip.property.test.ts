import { describe, it } from 'vitest';
import fc from 'fast-check';
import { warningTooltipText } from './warningTooltip';

const textArb = fc.string({ minLength: 1, maxLength: 40 }).filter((s) => s.trim().length > 0 && !s.includes('\n'));
const warningArb = fc.record({
  message: textArb,
  detail: fc.option(textArb, { nil: undefined }),
});

describe('warningTooltipText properties', () => {
  // Feature: haunted-ui, Property 3: tooltip text contains every warning's message and detail
  it('contains every warning message and every present detail', () => {
    fc.assert(
      fc.property(fc.array(warningArb, { maxLength: 8 }), (warnings) => {
        const text = warningTooltipText(warnings);
        return warnings.every(
          (w) => text.includes(w.message) && (w.detail === undefined || text.includes(w.detail)),
        );
      }),
      { numRuns: 100 },
    );
  });
});
// **Validates: Requirements 6.1, 6.2**
