import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { newDesignId } from './ids.js';
import { DesignSchema } from './schema.js';
import type { Point } from './types.js';

// Feature: hallowed-grounds-mcp-server, Property 2: Schema accepts exactly the valid entity ranges
// **Validates: Requirements 1.1, 1.2, 1.3, 1.4**

const NUM_RUNS = 100;
const coord = fc.double({ min: -1000, max: 1000, noNaN: true });
const point: fc.Arbitrary<Point> = fc.tuple(coord, coord);
const polygon = fc.array(point, { minLength: 3, maxLength: 8 });
const surface = fc.constantFrom('lawn', 'mulch', 'gravel');
const structureType = fc.constantFrom('house', 'shed', 'fence');
const postcode = fc.stringMatching(/^[0-9]{4}$/);
const northAngle = fc.double({ min: 0, max: 359, noNaN: true });
const spread = fc.double({ min: 0.01, max: 150, noNaN: true });

function makeDesign(o: {
  postcode: string;
  northAngle: number;
  lot: Point[];
  structurePoly: Point[];
  structureType: string;
  bedPoly: Point[];
  surface: string;
  spread: number;
}) {
  return {
    id: newDesignId(),
    name: 'Test',
    postcode: o.postcode,
    northAngle: o.northAngle,
    lotBoundary: o.lot,
    structures: [{ id: 's1', name: 'S', type: o.structureType, polygon: o.structurePoly }],
    beds: [{ id: 'b1', name: 'B', polygon: o.bedPoly, surface: o.surface }],
    plantPlacements: [{ id: 'p1', plantId: 'plant', bedId: 'b1', position: [0, 0], spread: o.spread }],
  };
}

const validDesign = fc
  .record({
    postcode,
    northAngle,
    lot: polygon,
    structurePoly: polygon,
    structureType,
    bedPoly: polygon,
    surface,
    spread,
  })
  .map(makeDesign);

const accepts = (d: unknown) => DesignSchema.safeParse(d).success;
const opts = { numRuns: NUM_RUNS };

describe('Feature: hallowed-grounds-mcp-server, Property 2: Schema accepts exactly the valid entity ranges', () => {
  it('accepts designs with all fields in range', () => {
    fc.assert(fc.property(validDesign, (d) => accepts(d)), opts);
  });

  it('rejects postcodes that are not exactly four digits', () => {
    const bad = fc.oneof(
      fc.stringMatching(/^[0-9]{0,3}$/),
      fc.stringMatching(/^[0-9]{5,8}$/),
      fc.string().filter((s) => !/^[0-9]{4}$/.test(s)),
    );
    fc.assert(fc.property(validDesign, bad, (d, pc) => !accepts({ ...d, postcode: pc })), opts);
  });

  it('rejects northAngle outside 0..359', () => {
    const bad = fc.oneof(
      fc.double({ min: -1e6, max: -1e-9, noNaN: true }),
      fc.double({ min: 359.000001, max: 1e6, noNaN: true }),
      fc.constantFrom(NaN, Infinity, -Infinity),
    );
    fc.assert(fc.property(validDesign, bad, (d, a) => !accepts({ ...d, northAngle: a })), opts);
  });

  it('accepts northAngle boundaries 0 and 359 and rejects 360', () => {
    fc.assert(
      fc.property(validDesign, (d) => accepts({ ...d, northAngle: 0 }) && accepts({ ...d, northAngle: 359 }) && !accepts({ ...d, northAngle: 360 })),
      opts,
    );
  });

  it('rejects spread outside 0.01..150 and accepts the boundaries', () => {
    const bad = fc.oneof(
      fc.double({ min: -1e6, max: 0.0099, noNaN: true }),
      fc.double({ min: 150.001, max: 1e6, noNaN: true }),
      fc.constantFrom(NaN, Infinity, -Infinity),
    );
    fc.assert(
      fc.property(validDesign, bad, (d, s) => {
        const withSpread = (v: number) => ({ ...d, plantPlacements: [{ ...d.plantPlacements[0], spread: v }] });
        return !accepts(withSpread(s)) && accepts(withSpread(0.01)) && accepts(withSpread(150));
      }),
      opts,
    );
  });

  it('rejects polygons with fewer than 3 points or non-finite coordinates', () => {
    const short = fc.array(point, { minLength: 0, maxLength: 2 });
    const nonFinite = fc.constantFrom(NaN, Infinity, -Infinity);
    fc.assert(
      fc.property(validDesign, short, nonFinite, fc.nat(2), (d, sp, nf, idx) => {
        const lotShort = { ...d, lotBoundary: sp };
        const bedShort = { ...d, beds: [{ ...d.beds[0], polygon: sp }] };
        const structShort = { ...d, structures: [{ ...d.structures[0], polygon: sp }] };
        const badLot = d.lotBoundary.map((p, i) => (i === idx ? ([nf, p[1]] as Point) : p));
        return !accepts(lotShort) && !accepts(bedShort) && !accepts(structShort) && !accepts({ ...d, lotBoundary: badLot });
      }),
      opts,
    );
  });

  it('rejects surface and structure type values outside the allowed sets', () => {
    const bad = fc.string().filter((s) => !['lawn', 'mulch', 'gravel', 'house', 'shed', 'fence'].includes(s));
    fc.assert(
      fc.property(validDesign, bad, (d, v) => {
        return (
          !accepts({ ...d, beds: [{ ...d.beds[0], surface: v }] }) &&
          !accepts({ ...d, structures: [{ ...d.structures[0], type: v }] })
        );
      }),
      opts,
    );
  });

  it('rejects placements whose bedId does not reference a bed', () => {
    fc.assert(
      fc.property(validDesign, fc.string({ minLength: 1 }).filter((s) => s !== 'b1'), (d, id) =>
        !accepts({ ...d, plantPlacements: [{ ...d.plantPlacements[0], bedId: id }] }),
      ),
      opts,
    );
  });

  it('rejects duplicate IDs across structures, beds and placements', () => {
    fc.assert(
      fc.property(validDesign, fc.constantFrom('s1', 'b1', 'p1'), (d, dupOf) => {
        // Give the structure the id of another entity (or duplicate its own group).
        const withDupBed = { ...d, beds: [d.beds[0], { ...d.beds[0] }] };
        const withDupCross = { ...d, structures: [{ ...d.structures[0], id: dupOf === 's1' ? 'b1' : dupOf }] };
        return !accepts(withDupBed) && !accepts(withDupCross);
      }),
      opts,
    );
  });
});
