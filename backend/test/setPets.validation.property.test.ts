import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { validateSetPetsBody } from '../src/validation/setPets.js';

// Feature: plants-and-sun, Property 59: The pets body validator accepts exactly objects with a boolean hasPets
// **Validates: Requirements 22.1-22.9**

const nonObjects = fc.oneof(
  fc.constant(null),
  fc.constant(undefined),
  fc.string(),
  fc.double(),
  fc.boolean(),
  fc.array(fc.anything()),
);

const nonBooleans = fc.oneof(
  fc.constant(undefined),
  fc.constant(null),
  fc.string(),
  fc.double(),
  fc.array(fc.boolean()),
  fc.object(),
);

describe('Feature: plants-and-sun, Property 59: The pets body validator accepts exactly objects with a boolean hasPets', () => {
  it('accepts any object with a boolean hasPets, ignoring extra keys', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.object(), (hasPets, extra) => {
        const r = validateSetPetsBody({ ...extra, hasPets });
        expect(r).toEqual({ ok: true, value: { hasPets } });
      }),
      { numRuns: 100 },
    );
  });

  it('rejects non-objects', () => {
    fc.assert(
      fc.property(nonObjects, (body) => {
        expect(validateSetPetsBody(body).ok).toBe(false);
      }),
      { numRuns: 100 },
    );
  });

  it('rejects objects whose hasPets is missing or not a boolean', () => {
    fc.assert(
      fc.property(fc.object(), nonBooleans, (base, hasPets) => {
        const { hasPets: _drop, ...rest } = base as Record<string, unknown>;
        expect(validateSetPetsBody(rest).ok).toBe(false);
        expect(validateSetPetsBody({ ...rest, hasPets }).ok).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});
