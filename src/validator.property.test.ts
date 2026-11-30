import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { validateAddBed, validateAddStructure, validateCreateDesign } from './validator.js';
import { DESIGN_ID_PATTERN } from './ids.js';
import { ENCLOSURE_TYPES, NEW_STRUCTURE_TYPES, OBSTACLE_TYPES } from './types.js';

const DESIGN_ID = '123e4567-e89b-42d3-a456-426614174000';
const NUM_RUNS = 100;

const point = fc.tuple(
  fc.double({ min: -1000, max: 1000, noNaN: true }),
  fc.double({ min: -1000, max: 1000, noNaN: true }),
);
const nonFinite = fc.constantFrom(NaN, Infinity, -Infinity);
const validPostcode = fc.stringMatching(/^[0-9]{4}$/);
const validName = fc.string({ minLength: 1, maxLength: 100 });
const validPoints = (min: number, max: number) => fc.array(point, { minLength: min, maxLength: max });
const surface = fc.constantFrom('mulch', 'gravel');

const validCreate = fc.record({
  name: validName,
  postcode: validPostcode,
  lot_boundary: validPoints(3, 20),
});
const validBed = fc.record({
  design_id: fc.constant(DESIGN_ID),
  name: validName,
  polygon: validPoints(3, 20),
  surface,
});

/** Run a rejection check and assert the field name is reported and input is untouched. */
function expectRejected(
  run: (input: unknown) => { ok: boolean; error?: { field: string; message: string } },
  input: unknown,
  field: string,
  indexInMessage?: number,
): void {
  const before = structuredClone(input);
  const result = run(input);
  expect(result.ok).toBe(false);
  expect(result.error?.field).toBe(field);
  if (indexInMessage !== undefined) {
    expect(result.error?.message).toContain(`[${indexInMessage}]`);
  }
  // No side effects: the validator never mutates its input.
  expect(input).toEqual(before);
}

describe('Feature: hallowed-grounds-mcp-server, Property 7: Invalid input is rejected with the field name and no side effects', () => {
  // **Validates: Requirements 4.2, 4.3, 4.4, 4.5, 5.2, 5.3, 5.8, 8.1, 8.2**

  it('rejects an empty create_design name', () => {
    fc.assert(
      fc.property(validCreate, (v) => {
        expectRejected(validateCreateDesign, { ...v, name: '' }, 'name');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('rejects a postcode that is not exactly four ASCII digits', () => {
    const badPostcode = fc.oneof(
      fc.string().filter((s) => !/^[0-9]{4}$/.test(s)),
      fc.stringMatching(/^[0-9]{1,3}$/),
      fc.stringMatching(/^[0-9]{5,8}$/),
      fc.constantFrom('٠٠٠٠', '12 4', '12a4', '１２３４', ''),
    );
    fc.assert(
      fc.property(validCreate, badPostcode, (v, postcode) => {
        expectRejected(validateCreateDesign, { ...v, postcode }, 'postcode');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('rejects a lot_boundary with too few points', () => {
    fc.assert(
      fc.property(validCreate, validPoints(0, 2), (v, lot_boundary) => {
        expectRejected(validateCreateDesign, { ...v, lot_boundary }, 'lot_boundary');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('rejects a lot_boundary with too many points', () => {
    // structuredClone + toEqual on 10,000+ points per run takes ~2.5-3s for 100
    // runs and exceeds the 5s default timeout under full-suite load. A JSON
    // snapshot gives the same no-mutation guarantee (all values are finite
    // numbers and strings) at a fraction of the cost.
    fc.assert(
      fc.property(validCreate, fc.integer({ min: 10_001, max: 10_050 }), (v, n) => {
        const lot_boundary = Array.from({ length: n }, (_, i) => [i, i % 7] as [number, number]);
        const input = { ...v, lot_boundary };
        const before = JSON.stringify(input);
        const result = validateCreateDesign(input);
        expect(result.ok).toBe(false);
        expect(result.ok ? undefined : result.error.field).toBe('lot_boundary');
        // No side effects: the validator never mutates its input.
        expect(JSON.stringify(input) === before).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  }, 60_000);

  it('rejects a non-finite lot_boundary coordinate and names the point index', () => {
    fc.assert(
      fc.property(
        validCreate,
        nonFinite,
        fc.nat(),
        fc.boolean(),
        (v, bad, idx, useX) => {
          const i = idx % v.lot_boundary.length;
          const lot_boundary = v.lot_boundary.map((p, j) =>
            j === i ? ((useX ? [bad, p[1]] : [p[0], bad]) as [number, number]) : p,
          );
          expectRejected(validateCreateDesign, { ...v, lot_boundary }, 'lot_boundary', i);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('rejects add_bed polygons with too few or too many points', () => {
    const badPolygon = fc.oneof(
      validPoints(0, 2),
      fc.integer({ min: 1001, max: 1050 }).map((n) =>
        Array.from({ length: n }, (_, i) => [i, i % 5] as [number, number]),
      ),
    );
    fc.assert(
      fc.property(validBed, badPolygon, (v, polygon) => {
        expectRejected(validateAddBed, { ...v, polygon }, 'polygon');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('rejects a non-finite add_bed polygon coordinate and names the point index', () => {
    fc.assert(
      fc.property(validBed, nonFinite, fc.nat(), fc.boolean(), (v, bad, idx, useX) => {
        const i = idx % v.polygon.length;
        const polygon = v.polygon.map((p, j) =>
          j === i ? ((useX ? [bad, p[1]] : [p[0], bad]) as [number, number]) : p,
        );
        expectRejected(validateAddBed, { ...v, polygon }, 'polygon', i);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('rejects a surface outside the allowed set', () => {
    const badSurface = fc.oneof(
      fc.string().filter((s) => !['mulch', 'gravel'].includes(s)),
      fc.constantFrom('lawn', 'LAWN', 'Lawn ', 'paving'),
    );
    fc.assert(
      fc.property(validBed, badSurface, (v, s) => {
        expectRejected(validateAddBed, { ...v, surface: s }, 'surface');
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('rejects an add_bed name that is empty or longer than 100 characters', () => {
    const badName = fc.oneof(
      fc.constant(''),
      fc.string({ minLength: 101, maxLength: 150 }),
    );
    fc.assert(
      fc.property(validBed, badName, (v, name) => {
        expectRejected(validateAddBed, { ...v, name }, 'name');
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

// ---------------------------------------------------------------------------
// validateAddStructure
// ---------------------------------------------------------------------------

const ALL_STRUCTURE_TYPES: readonly string[] = [
  ...OBSTACLE_TYPES,
  ...ENCLOSURE_TYPES,
  ...NEW_STRUCTURE_TYPES,
];
const structureType = fc.constantFrom(...ALL_STRUCTURE_TYPES);

const validStructure = fc.record({
  design_id: fc.constant(DESIGN_ID),
  name: validName,
  type: structureType,
  polygon: validPoints(3, 20),
});

/** Arbitrary non-string values (and a few odd ones) for type-confusion checks. */
const nonString = fc.oneof(
  fc.constant(undefined),
  fc.constant(null),
  fc.integer(),
  fc.boolean(),
  fc.array(fc.integer(), { maxLength: 3 }),
  fc.dictionary(fc.string({ maxLength: 4 }), fc.integer(), { maxKeys: 3 }),
);

function expectStructureRejected(
  input: Record<string, unknown>,
  field: string,
  messageContains: readonly string[],
): void {
  const before = JSON.stringify(input);
  const result = validateAddStructure(input);
  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.field).toBe(field);
    for (const text of messageContains) expect(result.error.message).toContain(text);
  }
  // No side effects: the validator never mutates its input.
  expect(JSON.stringify(input)).toBe(before);
}

describe('validateAddStructure invalid input', () => {
  // Feature: yard-structures-and-enclosures, Property 2: Invalid `design_id` is always rejected naming the field
  it('Property 2: rejects an invalid design_id naming the field', () => {
    // **Validates: Requirements 2.4, 15.1**
    const badId = fc.oneof(
      fc.string().filter((s) => !DESIGN_ID_PATTERN.test(s)),
      fc.constantFrom(DESIGN_ID.toUpperCase(), ` ${DESIGN_ID}`, `${DESIGN_ID}\n`, '', 'not-a-uuid'),
      // Right shape but wrong version / variant nibble.
      fc.constantFrom(
        '123e4567-e89b-12d3-a456-426614174000',
        '123e4567-e89b-42d3-c456-426614174000',
      ),
      nonString,
    );
    fc.assert(
      fc.property(validStructure, badId, (v, design_id) => {
        expectStructureRejected({ ...v, design_id }, 'design_id', []);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: yard-structures-and-enclosures, Property 3: Invalid `name` is always rejected stating the length range
  it('Property 3: rejects an invalid name stating the length range', () => {
    // **Validates: Requirements 2.5, 15.1**
    const badName = fc.oneof(
      fc.constant(''),
      fc.string({ minLength: 101, maxLength: 200 }),
      nonString,
    );
    fc.assert(
      fc.property(validStructure, badName, (v, name) => {
        expectStructureRejected({ ...v, name }, 'name', ['1 to 100']);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: yard-structures-and-enclosures, Property 4: Invalid `type` is always rejected listing accepted values
  it('Property 4: rejects an invalid type listing every accepted value', () => {
    // **Validates: Requirements 2.6, 15.1**
    const badType = fc.oneof(
      fc.string().filter((s) => !ALL_STRUCTURE_TYPES.includes(s)),
      fc.constantFrom('HOUSE', 'House ', 'bed', 'swimming_pool', 'greenhouse', ''),
      nonString,
    );
    fc.assert(
      fc.property(validStructure, badType, (v, type) => {
        expectStructureRejected({ ...v, type }, 'type', ALL_STRUCTURE_TYPES);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: yard-structures-and-enclosures, Property 5: Invalid `polygon` is always rejected stating the point-count range
  it('Property 5: rejects an invalid polygon stating the point-count range', () => {
    // **Validates: Requirements 2.7, 15.1**
    const badPolygon = fc.oneof(
      validPoints(0, 2),
      fc.integer({ min: 1001, max: 1050 }).map((n) =>
        Array.from({ length: n }, (_, i) => [i, i % 5] as [number, number]),
      ),
      // Non-arrays only: a 3-element array of non-pairs fails the per-point check instead.
      nonString.filter((v) => !Array.isArray(v)),
    );
    fc.assert(
      fc.property(validStructure, badPolygon, (v, polygon) => {
        expectStructureRejected({ ...v, polygon }, 'polygon', ['3 to 1000']);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: yard-structures-and-enclosures, Property 5: Invalid `polygon` is always rejected stating the point-count range
  it('Property 5: rejects a polygon with a non-finite or malformed point naming the field', () => {
    // **Validates: Requirements 2.7, 15.1**
    fc.assert(
      fc.property(
        validStructure,
        nonFinite,
        fc.nat(),
        fc.boolean(),
        (v, bad, idx, useX) => {
          const i = idx % v.polygon.length;
          const polygon = v.polygon.map((p, j) =>
            j === i ? ((useX ? [bad, p[1]] : [p[0], bad]) as [number, number]) : p,
          );
          expectStructureRejected({ ...v, polygon }, 'polygon', [`[${i}]`]);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: yard-structures-and-enclosures, Property 30: Invalid `height` is always rejected naming the field
  it('Property 30: rejects an invalid height naming the field and accepts in-range or absent heights', () => {
    // **Validates: Requirements 8.17, 15.1**
    const badHeight = fc.oneof(
      fc.double({ min: -1e6, max: -1e-9, noNaN: true }),
      fc.double({ min: 30.000001, max: 1e6, noNaN: true }),
      nonFinite,
      fc.double({ min: 0, max: 30, noNaN: true }).map((n) => String(n)),
      fc.constant(null),
      fc.boolean(),
      fc.array(fc.integer(), { maxLength: 2 }),
    );
    fc.assert(
      fc.property(validStructure, badHeight, (v, height) => {
        expectStructureRejected({ ...v, height }, 'height', ['0 to 30']);
      }),
      { numRuns: NUM_RUNS },
    );

    const goodHeight = fc.option(fc.double({ min: 0, max: 30, noNaN: true }), { nil: undefined });
    fc.assert(
      fc.property(validStructure, goodHeight, (v, height) => {
        const result = validateAddStructure(height === undefined ? v : { ...v, height });
        expect(result.ok).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
