import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { mapErrorMessage } from './errorMessage';
import { DEFAULT_MESSAGES } from './errors';

const PHRASES: Record<number, string> = {
  400: DEFAULT_MESSAGES.bad_request,
  404: DEFAULT_MESSAGES.not_found,
  502: DEFAULT_MESSAGES.bad_gateway,
  503: DEFAULT_MESSAGES.unavailable,
};

const count = (haystack: string, needle: string): number => haystack.split(needle).length - 1;

describe('mapErrorMessage property', () => {
  // Feature: haunted-ui, Property 10: error message mapping never leaks raw status tokens and never duplicates backend text
  // **Validates: Requirements 13.1, 13.2, 13.3, 13.4**
  it('never leaks 404 or not_found, and never repeats the Frontend phrase, for any backend text', () => {
    const backendText = fc.oneof(
      fc.string(),
      fc.constant(null),
      fc.constant(''),
      fc.stringMatching(/^\s*$/),
      fc.constantFrom(...Object.values(PHRASES)),
      fc.tuple(fc.string(), fc.constantFrom(...Object.values(PHRASES)), fc.string()).map(([a, p, b]) => a + p + b),
    );
    fc.assert(
      fc.property(fc.constantFrom(400, 404, 502, 503), backendText, (status, text) => {
        const m = mapErrorMessage(status, text);
        if (status === 404) {
          expect(m).not.toContain('404');
          expect(m).not.toContain('not_found');
        }
        const phrase = PHRASES[status].replace(/\.$/, '');
        expect(count(m, phrase)).toBeLessThanOrEqual(1);
        if (text === null || text.trim() === '' || text.toLowerCase().includes(phrase.toLowerCase())) {
          expect(m).toContain(phrase);
        }
      }),
      { numRuns: 100 },
    );
  });
});
