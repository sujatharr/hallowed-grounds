import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import type { WarningKind } from './checkDesign.js';
import { overlapFraction } from './plants/overlap.js';
import { SUN_BANDS } from './plants/sunBand.js';
import type { Plant, PlantCatalogue, SunClass } from './plants/types.js';
import type { Bed, Design, PlantPlacement, Point, Structure } from './types.js';

const YEAR = 2025;
const KINDS: WarningKind[] = ['scorch', 'sulk', 'crowding', 'pet_toxic', 'pet_unlisted', 'possum'];

function plant(id: string, over: Partial<Plant> = {}): Plant {
  return {
    id,
    commonName: `Common ${id}`,
    botanicalName: `Botanica ${id}`,
    category: 'herb',
    form: 'herb',
    sun: 'full',
    matureSpread: 1,
    matureHeight: 1,
    water: 'low',
    edible: false,
    toxicToPets: { status: 'non_toxic', note: 'n', checkedAgainst: 'ASPCA', checkedOn: '2025-01-31' },
    possumFavourite: false,
    brisbaneNotes: '',
    sources: [],
    verified: true,
    tags: [],
    ...over,
  };
}

function catalogueOf(plants: Plant[]): PlantCatalogue {
  const map = new Map(plants.map((p) => [p.id, p]));
  return { getPlant: (id) => map.get(id), searchPlants: () => plants };
}

const square = (x: number, y: number, s: number): Point[] => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

function design(over: Partial<Design> = {}): Design {
  return {
    id: 'd1',
    name: 'D',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: square(0, 0, 20),
    structures: [],
    beds: [],
    plantPlacements: [],
    ...over,
  };
}

const bed = (over: Partial<Bed> = {}): Bed => ({
  id: 'b1',
  name: 'Front',
  polygon: square(8, 8, 4),
  surface: 'mulch',
  ...over,
});

const placement = (id: string, plantId: string, position: Point, spread = 1, bedId = 'b1'): PlantPlacement => ({
  id,
  plantId,
  bedId,
  position,
  spread,
});

const SUNS: SunClass[] = ['full', 'part', 'shade'];
const KNOWN = ['k0', 'k1', 'k2', 'k3'];
const UNKNOWN = ['u0', 'u1'];

const plantArb = (id: string): fc.Arbitrary<Plant> =>
  fc
    .record({
      sun: fc.constantFrom(...SUNS),
      status: fc.constantFrom<'toxic' | 'non_toxic' | 'not_listed'>('toxic', 'non_toxic', 'not_listed'),
      possum: fc.boolean(),
      note: fc.string({ maxLength: 20 }),
    })
    .map((r) =>
      plant(id, {
        sun: r.sun,
        toxicToPets: { status: r.status, note: r.note, checkedAgainst: 'ASPCA', checkedOn: '2025-01-31' },
        possumFavourite: r.possum,
      }),
    );

const catalogueArb = fc
  .tuple(...KNOWN.map(plantArb))
  .map((ps) => ({ plants: ps, catalogue: catalogueOf(ps) }));

const pointArb: fc.Arbitrary<Point> = fc.tuple(
  fc.double({ min: 8, max: 12, noNaN: true }),
  fc.double({ min: 8, max: 12, noNaN: true }),
);

function placementsArb(ids: string[], max = 6): fc.Arbitrary<PlantPlacement[]> {
  return fc
    .array(
      fc.record({
        plantId: fc.constantFrom(...ids),
        position: pointArb,
        spread: fc.double({ min: 0.1, max: 4, noNaN: true }),
      }),
      { maxLength: max },
    )
    .map((rs) => rs.map((r, i) => placement(`p${String(i).padStart(2, '0')}`, r.plantId, r.position, r.spread)));
}

const structureArb: fc.Arbitrary<Structure[]> = fc.array(
  fc.record({
    x: fc.double({ min: 0, max: 14, noNaN: true }),
    y: fc.double({ min: 0, max: 14, noNaN: true }),
    s: fc.double({ min: 1, max: 6, noNaN: true }),
    height: fc.double({ min: 0, max: 8, noNaN: true }),
  }),
  { maxLength: 2 },
).map((rs) =>
  rs.map((r, i) => ({
    id: `s${i}`,
    name: `S${i}`,
    type: 'house' as const,
    polygon: square(r.x, r.y, r.s),
    height: r.height,
  })),
);

/** A design with one bed, optional house structures, and random placements. */
const bedDesignArb = (ids: string[]): fc.Arbitrary<Design> =>
  fc
    .record({
      structures: structureArb,
      placements: placementsArb(ids),
      northAngle: fc.integer({ min: 0, max: 359 }),
    })
    .map((r) =>
      design({ structures: r.structures, beds: [bed()], plantPlacements: r.placements, northAngle: r.northAngle }),
    );

const HEAVY = { numRuns: 25 };
const HEAVY_TIMEOUT = 30_000;

describe('checkDesign properties', () => {
  it(
    'Property 42: scorch/sulk iff hour conditions hold',
    () => {
      // Feature: plants-and-sun, Property 42: Scorch and sulk warnings are produced if and only if their hour conditions hold
      // **Validates: Requirements 9.7, 9.8**
      fc.assert(
        fc.property(catalogueArb, bedDesignArb(KNOWN), ({ catalogue }, d) => {
          const r = checkDesign(d, catalogue, YEAR);
          const b = r.beds[0]!;
          for (const p of d.plantPlacements) {
            const band = SUN_BANDS[catalogue.getPlant(p.plantId)!.sun];
            const mine = r.warnings.filter((w) => w.placementId === p.id);
            const scorch = mine.find((w) => w.kind === 'scorch');
            const sulk = mine.find((w) => w.kind === 'sulk');
            expect(scorch !== undefined).toBe(b.summerHours > band.max + 1);
            expect(sulk !== undefined).toBe(Math.min(b.summerHours, b.winterHours) < band.min - 1);
            if (scorch) expect(scorch.message).toContain('will scorch');
            if (sulk) expect(sulk.message).toContain('will sulk');
          }
        }),
        HEAVY,
      );
    },
    HEAVY_TIMEOUT,
  );

  it('Property 43: crowding for both placements iff overlap > 0.2', () => {
    // Feature: plants-and-sun, Property 43: Crowding warnings appear for both placements if and only if they overlap too much
    // **Validates: Requirements 9.9**
    fc.assert(
      fc.property(catalogueArb, placementsArb([...KNOWN, ...UNKNOWN], 8), ({ catalogue }, ps) => {
        const r = checkDesign(design({ plantPlacements: ps }), catalogue, YEAR);
        for (const p of ps) {
          const expected = ps.filter(
            (q) =>
              q !== p &&
              overlapFraction({ center: p.position, diameter: p.spread }, { center: q.position, diameter: q.spread }) > 0.2,
          ).length;
          const got = r.warnings.filter((w) => w.placementId === p.id && w.kind === 'crowding').length;
          expect(got).toBe(expected);
        }
      }),
      { numRuns: 100 },
    );
  });

  it(
    'Property 44: pet and possum warnings match their conditions',
    () => {
      // Feature: plants-and-sun, Property 44: pet and possum warnings match their conditions
      // **Validates: Requirements 9.10, 9.11, 9.21-9.25**
      const enclosedArb = fc
        .tuple(catalogueArb, placementsArb(KNOWN), fc.boolean(), fc.constantFrom<boolean | undefined>(true, false, undefined))
        .map(([c, ps, enclosed, hasPets]) => {
        const glass: Structure = {
          id: 'g1',
          name: 'Glass',
          type: 'glasshouse',
          polygon: square(6, 6, 8),
          height: 3,
        };
        const base = enclosed
          ? design({ structures: [glass], beds: [bed({ enclosureId: 'g1' })], plantPlacements: ps })
          : design({ beds: [bed()], plantPlacements: ps });
        const d: Design = { ...base };
        if (hasPets !== undefined) d.hasPets = hasPets;
        return { ...c, d, enclosed };
      });
      fc.assert(
        fc.property(enclosedArb, ({ catalogue, d, enclosed }) => {
          const r = checkDesign(d, catalogue, YEAR);
          for (const p of d.plantPlacements) {
            const pl = catalogue.getPlant(p.plantId)!;
            const mine = r.warnings.filter((w) => w.placementId === p.id);
            const toxic = mine.find((w) => w.kind === 'pet_toxic');
            expect(toxic !== undefined).toBe(pl.toxicToPets.status === 'toxic');
            if (toxic) expect(toxic.message).toContain(pl.toxicToPets.note);
            const unlisted = mine.find((w) => w.kind === 'pet_unlisted');
            expect(unlisted !== undefined).toBe(pl.toxicToPets.status === 'not_listed' && d.hasPets === true);
            if (unlisted) {
              expect(unlisted.message).toBe('No ASPCA data \u2014 check with your vet');
              expect(unlisted.detail).toBe(pl.toxicToPets.note);
            }
            for (const w of mine) if (w.kind !== 'pet_unlisted') expect('detail' in w).toBe(false);
            expect(mine.some((w) => w.kind === 'possum')).toBe(pl.possumFavourite && !enclosed);
          }
        }),
        HEAVY,
      );
    },
    HEAVY_TIMEOUT,
  );

  it(
    'Property 45: unknown plantId placements skip plant warnings, are listed, still crowd',
    () => {
      // Feature: plants-and-sun, Property 45: Unknown plantId placements skip plant warnings but are listed and still measured for crowding
      // **Validates: Requirements 9.12**
      fc.assert(
        fc.property(catalogueArb, bedDesignArb([...KNOWN, ...UNKNOWN]), ({ catalogue }, d) => {
          const r = checkDesign(d, catalogue, YEAR);
          const unknownIds = new Set(d.plantPlacements.map((p) => p.plantId).filter((id) => !catalogue.getPlant(id)));
          expect([...r.unknownPlantIds].sort()).toEqual([...unknownIds].sort());
          for (const p of d.plantPlacements.filter((q) => unknownIds.has(q.plantId))) {
            const plantKinds = r.warnings.filter(
              (w) => w.placementId === p.id && w.kind !== 'crowding',
            );
            expect(plantKinds).toEqual([]);
            const expected = d.plantPlacements.filter(
              (q) =>
                q !== p &&
                overlapFraction({ center: p.position, diameter: p.spread }, { center: q.position, diameter: q.spread }) > 0.2,
            ).length;
            expect(r.warnings.filter((w) => w.placementId === p.id && w.kind === 'crowding').length).toBe(expected);
          }
        }),
        HEAVY,
      );
    },
    HEAVY_TIMEOUT,
  );

  it(
    'Property 46: checkDesign is pure and deterministic',
    () => {
      // Feature: plants-and-sun, Property 46: check_design is a pure, deterministic function of its inputs
      // **Validates: Requirements 9.14**
      fc.assert(
        fc.property(catalogueArb, bedDesignArb([...KNOWN, ...UNKNOWN]), ({ catalogue }, d) => {
          const snapshot = JSON.stringify(d);
          const a = checkDesign(d, catalogue, YEAR);
          const b = checkDesign(d, catalogue, YEAR);
          expect(b).toEqual(a);
          expect(JSON.stringify(d)).toBe(snapshot);
        }),
        HEAVY,
      );
    },
    HEAVY_TIMEOUT,
  );

  it(
    'Property 47: warnings are ordered by placement then kind',
    () => {
      // Feature: plants-and-sun, Property 47: Warnings are ordered by placement then kind (pet_unlisted between pet_toxic and possum)
      // **Validates: Requirements 9.15, 9.21-9.25**
      fc.assert(
        fc.property(catalogueArb, bedDesignArb([...KNOWN, ...UNKNOWN]), ({ catalogue }, d0) => {
          const d: Design = { ...d0, hasPets: true };
          const { warnings } = checkDesign(d, catalogue, YEAR);
          for (let i = 1; i < warnings.length; i++) {
            const a = warnings[i - 1]!;
            const b = warnings[i]!;
            if (a.placementId === b.placementId) {
              expect(KINDS.indexOf(a.kind)).toBeLessThanOrEqual(KINDS.indexOf(b.kind));
            } else {
              expect(a.placementId < b.placementId).toBe(true);
            }
          }
        }),
        HEAVY,
      );
    },
    HEAVY_TIMEOUT,
  );

  it('Property 49: plants map covers exactly the catalogue-known placements', () => {
    // Feature: plants-and-sun, Property 49: The plants map covers exactly the catalogue-known placements
    // **Validates: Requirements 9.20**
    fc.assert(
      fc.property(catalogueArb, placementsArb([...KNOWN, ...UNKNOWN], 8), ({ catalogue }, ps) => {
        const r = checkDesign(design({ plantPlacements: ps }), catalogue, YEAR);
        const expectedIds = [...new Set(ps.map((p) => p.plantId).filter((id) => catalogue.getPlant(id)))].sort();
        expect(Object.keys(r.plants).sort()).toEqual(expectedIds);
        for (const id of expectedIds) {
          const pl = catalogue.getPlant(id)!;
          // plan-3d-view adds matureSpread / matureHeight; strip only those, then compare the rest.
          const { matureSpread, matureHeight, ...rest } = r.plants[id]!;
          expect(matureSpread).toEqual(pl.matureSpread);
          expect(matureHeight).toEqual(pl.matureHeight);
          expect(rest).toEqual({
            commonName: pl.commonName,
            botanicalName: pl.botanicalName,
            category: pl.category,
            form: pl.form,
          });
        }
      }),
      { numRuns: 100 },
    );
  });

  it('Property 50: no placements means no warnings', () => {
    // Feature: plants-and-sun, Property 50: No placements means no warnings
    // **Validates: Requirements 9.20**
    fc.assert(
      fc.property(
        catalogueArb,
        fc.array(fc.constant(null), { maxLength: 0 }),
        fc.integer({ min: 0, max: 359 }),
        ({ catalogue }, _e, north) => {
          const r = checkDesign(design({ northAngle: north, beds: [bed()] }), catalogue, YEAR);
          expect(r.warnings).toEqual([]);
        },
      ),
      { numRuns: 100 },
    );
  }, HEAVY_TIMEOUT);
});

describe('checkDesign unit tests', () => {
  const cat = catalogueOf([
    plant('sunny', { sun: 'full' }),
    plant('shady', { sun: 'shade' }),
    plant('cat', { toxicToPets: { status: 'toxic', note: 'Lilies harm cats', checkedAgainst: 'ASPCA', checkedOn: '2025-01-31' } }),
    plant('possy', { possumFavourite: true }),
  ]);

  it('reports sulk for a full-sun plant under a tall shading house', () => {
    const house: Structure = { id: 's1', name: 'H', type: 'house', polygon: square(4, 11, 12), height: 30 };
    const d = design({ structures: [house], beds: [bed()], plantPlacements: [placement('p1', 'sunny', [10, 10])] });
    const r = checkDesign(d, cat, YEAR);
    expect(r.beds[0]!.winterHours).toBeLessThan(5);
    expect(r.warnings.some((w) => w.kind === 'sulk' && w.message.includes('will sulk'))).toBe(true);
  });

  it('reports scorch for a shade plant in an open bed', () => {
    const d = design({ beds: [bed()], plantPlacements: [placement('p1', 'shady', [10, 10])] });
    const r = checkDesign(d, cat, YEAR);
    expect(r.beds[0]!.summerHours).toBeGreaterThan(4);
    expect(r.warnings.map((w) => w.kind)).toContain('scorch');
    expect(r.warnings.find((w) => w.kind === 'scorch')!.message).toContain('will scorch');
  });

  it('reports crowding on both placements', () => {
    const d = design({
      plantPlacements: [placement('p1', 'sunny', [5, 5], 2), placement('p2', 'sunny', [5.5, 5], 2)],
    });
    const w = checkDesign(d, cat, YEAR).warnings.filter((x) => x.kind === 'crowding');
    expect(w.map((x) => x.placementId)).toEqual(['p1', 'p2']);
  });

  it('does not report crowding for separated placements', () => {
    const d = design({
      plantPlacements: [placement('p1', 'sunny', [2, 2], 1), placement('p2', 'sunny', [8, 8], 1)],
    });
    expect(checkDesign(d, cat, YEAR).warnings).toEqual([]);
  });

  it('reports pet_toxic with the toxicity note', () => {
    const d = design({ beds: [bed()], plantPlacements: [placement('p1', 'cat', [10, 10])] });
    const w = checkDesign(d, cat, YEAR).warnings.find((x) => x.kind === 'pet_toxic');
    expect(w?.message).toContain('Lilies harm cats');
  });

  it('reports possum only when the bed has no enclosure', () => {
    const open = design({ beds: [bed()], plantPlacements: [placement('p1', 'possy', [10, 10])] });
    expect(checkDesign(open, cat, YEAR).warnings.map((w) => w.kind)).toContain('possum');
    const glass: Structure = { id: 'g1', name: 'G', type: 'glasshouse', polygon: square(6, 6, 8), height: 3 };
    const closed = design({
      structures: [glass],
      beds: [bed({ enclosureId: 'g1' })],
      plantPlacements: [placement('p1', 'possy', [10, 10])],
    });
    expect(checkDesign(closed, cat, YEAR).warnings.map((w) => w.kind)).not.toContain('possum');
  });

  it('lists unknown plantIds and gives them no plant warnings but crowds them', () => {
    const d = design({
      beds: [bed()],
      plantPlacements: [placement('p1', 'ghost', [10, 10], 2), placement('p2', 'sunny', [10.2, 10], 2)],
    });
    const r = checkDesign(d, cat, YEAR);
    expect(r.unknownPlantIds).toEqual(['ghost']);
    expect(r.plants).toHaveProperty('sunny');
    expect(r.plants).not.toHaveProperty('ghost');
    expect(r.warnings.filter((w) => w.placementId === 'p1').map((w) => w.kind)).toEqual(['crowding']);
  });

  it('returns no warnings for an empty design', () => {
    expect(checkDesign(design({ beds: [bed()] }), cat, YEAR).warnings).toEqual([]);
  });
  describe('pet warnings', () => {
    const note = (status: 'toxic' | 'non_toxic' | 'not_listed', n: string) => ({
      status,
      note: n,
      checkedAgainst: 'ASPCA' as const,
      checkedOn: '2025-01-31',
    });
    const long = 'x'.repeat(200);
    const pc = catalogueOf([
      plant('tox', { toxicToPets: note('toxic', 'Harmful to dogs') }),
      plant('nt', { toxicToPets: note('non_toxic', 'Safe') }),
      plant('unl', { toxicToPets: note('not_listed', 'Not in ASPCA list; unverified') }),
      plant('unlong', { toxicToPets: note('not_listed', long) }),
    ]);
    const run = (plantId: string, hasPets?: boolean) => {
      const d = design({ beds: [bed()], plantPlacements: [placement('p1', plantId, [10, 10])] });
      if (hasPets !== undefined) d.hasPets = hasPets;
      return checkDesign(d, pc, YEAR).warnings;
    };
    const kinds = (ws: { kind: string }[]) => ws.map((w) => w.kind);

    it('reports pet_unlisted with hasPets true, with fixed message and full note as detail', () => {
      const w = run('unl', true).find((x) => x.kind === 'pet_unlisted');
      expect(w?.message).toBe('No ASPCA data \u2014 check with your vet');
      expect(w?.detail).toBe('Not in ASPCA list; unverified');
    });

    it('keeps a 200-character note whole in detail and message within 200', () => {
      const w = run('unlong', true).find((x) => x.kind === 'pet_unlisted')!;
      expect(w.detail).toBe(long);
      expect(w.message.length).toBeLessThanOrEqual(200);
    });

    it('omits pet_unlisted when hasPets is false or absent', () => {
      expect(kinds(run('unl', false))).not.toContain('pet_unlisted');
      expect(kinds(run('unl'))).not.toContain('pet_unlisted');
    });

    it('reports pet_toxic for toxic plants with hasPets true, false and absent', () => {
      for (const hp of [true, false, undefined]) {
        const w = run('tox', hp).find((x) => x.kind === 'pet_toxic');
        expect(w?.message).toContain('Harmful to dogs');
      }
    });

    it('gives non_toxic plants no pet warning', () => {
      for (const hp of [true, false, undefined]) {
        expect(kinds(run('nt', hp)).filter((k) => k.startsWith('pet_'))).toEqual([]);
      }
    });

    it('sets no detail property on any other kind', () => {
      const d = design({
        beds: [bed()],
        hasPets: true,
        plantPlacements: [placement('p1', 'tox', [10, 10], 2), placement('p2', 'tox', [10.2, 10], 2)],
      });
      const ws = checkDesign(d, pc, YEAR).warnings;
      expect(ws.length).toBeGreaterThan(0);
      for (const w of ws) expect('detail' in w).toBe(false);
    });

    it('orders pet_unlisted between pet_toxic and possum', () => {
      const oc = catalogueOf([
        plant('shade', { sun: 'shade', toxicToPets: note('not_listed', 'n'), possumFavourite: true }),
      ]);
      const d = design({
        beds: [bed()],
        hasPets: true,
        plantPlacements: [placement('p1', 'shade', [10, 10], 2), placement('p2', 'shade', [10.2, 10], 2)],
      });
      const k = kinds(checkDesign(d, oc, YEAR).warnings.filter((w) => w.placementId === 'p1'));
      expect(k).toEqual(['scorch', 'crowding', 'pet_unlisted', 'possum']);
    });
  });});
