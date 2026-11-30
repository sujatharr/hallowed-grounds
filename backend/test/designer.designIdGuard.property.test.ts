import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { isAllowedDesignId } from '../src/agent/loop.js';

// Feature: designer, Property 27: The designId guard allows exactly the Chat_Design, its Drafts at request start, and Drafts created earlier in the request
// **Validates: Requirements 7.27**

const idArb = fc.string({ minLength: 1, maxLength: 6 });

describe('Property 27: isAllowedDesignId', () => {
  it('returns true iff the id is the Chat_Design, a start-of-request Draft, or a Draft created in the request', () => {
    fc.assert(
      fc.property(
        idArb,
        fc.array(idArb, { maxLength: 6 }),
        fc.array(idArb, { maxLength: 6 }),
        fc.oneof(idArb, fc.integer(), fc.constant(null), fc.constant(undefined), fc.boolean()),
        fc.option(fc.nat(20), { nil: undefined }),
        (chat, atStart, created, requested, pick) => {
          const known = [chat, ...atStart, ...created];
          const id = pick === undefined ? requested : known[pick % known.length];
          const startSet = new Set(atStart);
          const createdSet = new Set(created);
          const expected =
            typeof id === 'string' && (id === chat || startSet.has(id) || createdSet.has(id));
          expect(isAllowedDesignId(chat, id, startSet, createdSet)).toBe(expected);
        },
      ),
      { numRuns: 20 },
    );
  });

  it('rejects an unrelated id and non-string ids', () => {
    fc.assert(
      fc.property(
        idArb,
        fc.array(idArb, { maxLength: 6 }),
        fc.array(idArb, { maxLength: 6 }),
        idArb,
        (chat, atStart, created, other) => {
          fc.pre(other !== chat && !atStart.includes(other) && !created.includes(other));
          expect(isAllowedDesignId(chat, other, new Set(atStart), new Set(created))).toBe(false);
          expect(isAllowedDesignId(chat, 5, new Set(atStart), new Set(created))).toBe(false);
        },
      ),
      { numRuns: 20 },
    );
  });
});
