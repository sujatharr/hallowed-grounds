import fc from 'fast-check';
import { describe, it, expect } from 'vitest';
import { isDesignNotFound, NOT_FOUND_PREFIX } from '../src/mcp/designNotFound.js';
import type { McpCallResult } from '../src/mcp/types.js';

// Feature: groundskeeper-backend, Property 17
// **Validates: Requirements 6.6, 6.7, 9.3, 9.4**

const NEAR_MISS_PREFIXES = ['NOT_FOUND', 'not_found:', ' NOT_FOUND:', 'NOT FOUND:', 'NOTFOUND:', 'NOT_FOUN:', ''];

const text = fc.oneof(
  fc.string(),
  fc.string().map((s) => NOT_FOUND_PREFIX + s),
  fc.tuple(fc.constantFrom(...NEAR_MISS_PREFIXES), fc.string()).map(([p, s]) => p + s),
);

const item = fc.oneof(
  text.map((t) => ({ type: 'text', text: t })),
  text.map((t) => ({ type: 'image', text: t })),
  fc.constant({ type: 'text' }),
);

const isError = fc.constantFrom<boolean | undefined>(true, false, undefined);

const result: fc.Arbitrary<McpCallResult> = fc
  .tuple(isError, fc.array(item, { maxLength: 4 }))
  .map(([e, content]) => (e === undefined ? { content } : { isError: e, content }));

describe('Property 17: isDesignNotFound matches exactly the NOT_FOUND:-prefixed error results', () => {
  it('returns true iff isError is true and some text item starts with NOT_FOUND:', () => {
    fc.assert(
      fc.property(result, (r) => {
        const expected =
          r.isError === true &&
          r.content.some((c) => c.type === 'text' && typeof c.text === 'string' && c.text.startsWith('NOT_FOUND:'));
        expect(isDesignNotFound(r)).toBe(expected);
      }),
      { numRuns: 200 },
    );
  });

  it('is true for an error result whose text starts with the prefix, false when isError is not true', () => {
    fc.assert(
      fc.property(fc.string(), (s) => {
        const content = [{ type: 'text', text: NOT_FOUND_PREFIX + s }];
        expect(isDesignNotFound({ isError: true, content })).toBe(true);
        expect(isDesignNotFound({ isError: false, content })).toBe(false);
        expect(isDesignNotFound({ content })).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});
