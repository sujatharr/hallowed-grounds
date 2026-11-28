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
const surface = fc.constantFrom('mulch', 'gravel');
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
    hasPets: false,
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
    const bad = fc.string().filter((s) => !['mulch', 'gravel', 'house', 'shed', 'fence'].includes(s));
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

// ---- yard-structures-and-enclosures: heights and enclosureId round trip ----

const ENCLOSURE_TYPES = ['netted_enclosure', 'shade_house', 'glasshouse'];
const allStructureTypes = fc.constantFrom(
  'house', 'shed', 'fence', 'water_tank', 'compost_bin', 'patio', 'path', 'seating',
  ...ENCLOSURE_TYPES,
);
// `+ 0` turns -0 into 0, which JSON cannot preserve.
const cleanPoint: fc.Arbitrary<Point> = fc.tuple(coord.map((n) => n + 0), coord.map((n) => n + 0));
const cleanPolygon = fc.array(cleanPoint, { minLength: 3, maxLength: 6 });
const heightInRange = fc.double({ min: 0, max: 30, noNaN: true }).map((n) => n + 0);
const heightOutOfRange = fc.oneof(
  fc.double({ min: -1e6, max: -1e-9, noNaN: true }),
  fc.double({ min: 30.000001, max: 1e6, noNaN: true }),
  fc.constantFrom(NaN, Infinity, -Infinity),
);

const structureWithHeight = fc.record({
  type: allStructureTypes,
  polygon: cleanPolygon,
  height: fc.option(heightInRange, { nil: undefined }),
});

// Designs with 0..4 structures (heights absent or in range) and 0..3 beds.
// Bed enclosureId values are built by hand: the id of an Enclosure structure, or absent.
const designWithStructures = fc
  .record({
    structures: fc.array(structureWithHeight, { maxLength: 4 }),
    beds: fc.array(
      fc.record({
        polygon: cleanPolygon,
        surface,
        pick: fc.option(fc.nat(), { nil: undefined }),
      }),
      { maxLength: 3 },
    ),
    lot: cleanPolygon,
    postcode,
    northAngle,
  })
  .map((o) => {
    const structures = o.structures.map((s, i) => {
      const base = { id: `s${i}`, name: `S${i}`, type: s.type, polygon: s.polygon };
      return s.height === undefined ? base : { ...base, height: s.height };
    });
    const enclosureIds = structures.filter((s) => ENCLOSURE_TYPES.includes(s.type)).map((s) => s.id);
    const beds = o.beds.map((b, i) => {
      const base = { id: `b${i}`, name: `B${i}`, polygon: b.polygon, surface: b.surface };
      return b.pick === undefined || enclosureIds.length === 0
        ? base
        : { ...base, enclosureId: enclosureIds[b.pick % enclosureIds.length] };
    });
    return {
      id: newDesignId(),
      name: 'Test',
      postcode: o.postcode,
      northAngle: o.northAngle + 0,
      lotBoundary: o.lot,
      structures,
      beds,
      plantPlacements: [] as unknown[],
      hasPets: false,
    };
  });

describe('Feature: yard-structures-and-enclosures, Property 32: DesignSchema accepts exactly the heights in range', () => {
  // Feature: yard-structures-and-enclosures, Property 32: DesignSchema accepts exactly the heights in range
  // **Validates: Requirements 15.1, 15.6, 8.19, 8.20**
  it('round-trips designs whose structure heights are absent or in 0..30', () => {
    fc.assert(
      fc.property(designWithStructures, (d) => {
        const parsed = DesignSchema.parse(JSON.parse(JSON.stringify(d)));
        expect(parsed).toEqual(d);
      }),
      opts,
    );
  });

  // Feature: yard-structures-and-enclosures, Property 32: DesignSchema accepts exactly the heights in range
  it('rejects a structure height outside 0..30 or not finite', () => {
    fc.assert(
      fc.property(
        designWithStructures.filter((d) => d.structures.length > 0),
        heightOutOfRange,
        fc.nat(),
        (d, h, idx) => {
          const i = idx % d.structures.length;
          const structures = d.structures.map((s, j) => (j === i ? { ...s, height: h } : s));
          return !accepts({ ...d, structures });
        },
      ),
      opts,
    );
  });

  // Feature: yard-structures-and-enclosures, Property 32: DesignSchema accepts exactly the heights in range
  it('accepts the boundary heights 0 and 30', () => {
    fc.assert(
      fc.property(
        designWithStructures.filter((d) => d.structures.length > 0),
        (d) => {
          const withH = (h: number) => ({ ...d, structures: d.structures.map((s) => ({ ...s, height: h })) });
          return accepts(withH(0)) && accepts(withH(30)) && !accepts(withH(30.0001)) && !accepts(withH(-0.0001));
        },
      ),
      opts,
    );
  });
});

describe('Feature: yard-structures-and-enclosures, Round-trip: Designs with structures, enclosureId and heights survive JSON and DesignSchema', () => {
  // Feature: yard-structures-and-enclosures, Property 32 (round-trip with derived enclosureId): serialisation round trip
  // **Validates: Requirements 8.11, 15.1, 15.6**
  it('keeps enclosureId values and heights unchanged through stringify and parse', () => {
    fc.assert(
      fc.property(designWithStructures, (d) => {
        const parsed = DesignSchema.parse(JSON.parse(JSON.stringify(d)));
        expect(parsed.beds).toEqual(d.beds);
        expect(parsed.structures).toEqual(d.structures);
        expect(parsed).toEqual(d);
      }),
      opts,
    );
  });
});
