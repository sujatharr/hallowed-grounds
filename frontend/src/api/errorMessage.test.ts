import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { mapErrorMessage } from './errorMessage';
import { DEFAULT_MESSAGES } from './errors';

describe('mapErrorMessage', () => {
  it('404 for a design is plain', () => {
    const m = mapErrorMessage(404, 'Design not found: abc');
    expect(m).toBe(DEFAULT_MESSAGES.not_found);
  });

  it('404 for an item mentions the plan may be out of date', () => {
    const m = mapErrorMessage(404, 'Item not found: x1');
    expect(m).toContain('item could not be found');
    expect(m).toContain('out of date');
  });

  it('400 keeps useful backend text, but not a duplicate', () => {
    expect(mapErrorMessage(400, 'bad postcode')).toBe('The request was not accepted: bad postcode');
    expect(mapErrorMessage(400, 'The request was not accepted.')).toBe(DEFAULT_MESSAGES.bad_request);
    expect(mapErrorMessage(400, null)).toBe(DEFAULT_MESSAGES.bad_request);
  });

  it('502 and 503 use their own messages', () => {
    expect(mapErrorMessage(502, 'x')).toBe(DEFAULT_MESSAGES.bad_gateway);
    expect(mapErrorMessage(503, null)).toBe(DEFAULT_MESSAGES.unavailable);
  });

  // Feature: haunted-ui, Property 10: error message mapping never leaks raw status tokens and never duplicates backend text
  // **Validates: Requirements 13.1, 13.2, 13.3, 13.4**
  it('never leaks 404 or not_found for 404 and never repeats the Frontend phrase', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(400, 404, 502, 503),
        fc.oneof(fc.string(), fc.constant(null), fc.constant('The request was not accepted.'), fc.constant('The design was not found.')),
        (status, text) => {
          const m = mapErrorMessage(status, text);
          if (status === 404) {
            expect(m).not.toContain('404');
            expect(m).not.toContain('not_found');
          }
          const phrase = 'The request was not accepted';
          expect(m.split(phrase).length - 1).toBeLessThanOrEqual(1);
        },
      ),
      { numRuns: 100 },
    );
  });
});
