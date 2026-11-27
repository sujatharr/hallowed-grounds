import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { newDesignId } from './ids.js';
import { addBed, addStructure } from './operations.js';
import type { Design, Point, StructureType } from './types.js';

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

// Lot [0,w]x[0,h], counter-clockwise: edge 0 bottom (y=0), 1 right (x=w),
// 2 top (y=h), 3 left (x=0).
function build(
  w: number,
  h: number,
  cents: (number | null)[],
  reverse: boolean,
): { design: Design; polygon: Point[]; edgeMap: number[] } {
  const [c0, c1, c2, c3] = cents;
  const x1 = 2 - (c3 ?? 0) / 100 - (c3 === null ? 0 : 2);
  const x2 = w - 2 + (c1 === null ? 0 : 2 + c1 / 100);
  const y1 = 2 - (c0 ?? 0) / 100 - (c0 === null ? 0 : 2);
  const y2 = h - 2 + (c2 === null ? 0 : 2 + c2 / 100);
  const ring = rect(0, 0, w, h);
  // Reversed storage: [p0,p3,p2,p1]; edge i' runs ring'[i']->ring'[i'+1].
  // Reversed edges: 0: p0->p3 (left), 1: p3->p2 (top), 2: p2->p1 (right), 3: p1->p0 (bottom).
  const lotBoundary = reverse ? [ring[0]!, ring[3]!, ring[2]!, ring[1]!] : ring;
  const edgeMap = reverse ? [3, 2, 1, 0] : [0, 1, 2, 3]; // geometric edge -> stored index
  const design: Design = {
    id: newDesignId(),
    name: 'Lot',
    postcode: '0800',
    northAngle: 0,
    lotBoundary,
    structures: [],
    beds: [],
    plantPlacements: [],
  };
  return { design, polygon: rect(x1, y1, x2, y2), edgeMap };
}

const dims = fc.record({
  w: fc.integer({ min: 10, max: 60 }),
  h: fc.integer({ min: 10, max: 60 }),
  reverse: fc.boolean(),
});
const centsArb = fc.integer({ min: 1, max: 2000 });

describe('containment warning property tests', () => {
  it(
    'Feature: hallowed-grounds-mcp-server, Property 17: Containment warning names the greatest-overshoot edge and distance',
    () => {
      // **Validates: Requirements 5.4, 5.10, 8.3, 10.6**
      fc.assert(
        fc.property(
          dims,
          fc.array(fc.option(centsArb, { nil: null }), { minLength: 4, maxLength: 4 }),
          (d, cents) => {
            const present = cents.filter((c): c is number => c !== null);
            fc.pre(present.length >= 1);
            // Distinct by at least 0.02 m to avoid rounding ties.
            const sorted = [...present].sort((a, b) => b - a);
            fc.pre(sorted.length === 1 || sorted[0]! - sorted[1]! >= 2);

            const { design, polygon, edgeMap } = build(d.w, d.h, cents, d.reverse);
            const before = structuredClone(design);
            const result = addBed(design, { name: 'Bed', polygon, surface: 'mulch' }, newDesignId());

            expect(result.ok).toBe(false);
            if (result.ok) return;
            expect(result.kind).toBe('outside_lot');
            expect(result.message.length).toBeLessThanOrEqual(200);

            const geoEdge = cents.indexOf(sorted[0]!);
            const expectedIndex = edgeMap[geoEdge]!;
            expect(result.message).toContain(`lot edge ${expectedIndex}`);
            expect(result.message).toContain(`${(sorted[0]! / 100).toFixed(2)} m`);
            expect(design).toEqual(before);
          },
        ),
        { numRuns: 200 },
      );
    },
  );

  it(
    'Feature: hallowed-grounds-mcp-server, Property 17: Containment warning breaks exact ties toward the lowest edge index',
    () => {
      // **Validates: Requirements 5.4, 5.10, 8.3, 10.6**
      fc.assert(
        fc.property(dims, centsArb, (d, c) => {
          // Bottom (edge 0) and left (edge 3) overshoot by the same amount.
          const { design, polygon, edgeMap } = build(d.w, d.h, [c, null, null, c], d.reverse);
          const result = addBed(design, { name: 'Bed', polygon, surface: 'mulch' }, newDesignId());
          expect(result.ok).toBe(false);
          if (result.ok) return;
          const expectedIndex = Math.min(edgeMap[0]!, edgeMap[3]!);
          expect(result.message.length).toBeLessThanOrEqual(200);
          expect(result.message).toContain(`lot edge ${expectedIndex}`);
          expect(result.message).toContain(`${(c / 100).toFixed(2)} m`);
        }),
        { numRuns: 100 },
      );
    },
  );
});

// ---------------------------------------------------------------------------
// Rejection-message properties for addStructure / addBed (Properties 26-28)
// ---------------------------------------------------------------------------

type Scenario = {
  label: string;
  conflictName: string;
  /** For Partial_Cover scenarios: which word the message must contain. */
  partialCover?: 'Bed' | 'Enclosure';
  run: () => { ok: boolean; message?: string };
};

const lot = rect(0, 0, 100, 100);
const existingPoly = rect(10, 10, 30, 30);
const partialPoly = rect(20, 20, 40, 40); // shares interior, not contained either way
const farPoly = rect(60, 60, 70, 70);

const nameChars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 _-';
const nameArb = fc
  .oneof(
    { weight: 2, arbitrary: fc.integer({ min: 1, max: 60 }) },
    { weight: 3, arbitrary: fc.integer({ min: 100, max: 500 }) },
  )
  .chain((len) =>
    fc
      .array(fc.constantFrom(...nameChars.split('')), { minLength: len, maxLength: len })
      .map((cs) => cs.join('')),
  )
  .filter((n) => n !== 'Cand');

function baseDesign(): Design {
  return {
    id: newDesignId(),
    name: 'Lot',
    postcode: '0800',
    northAngle: 0,
    lotBoundary: lot,
    structures: [],
    beds: [],
    plantPlacements: [],
  };
}

const obstacleTypeArb = fc.constantFrom<StructureType>('house', 'shed', 'fence', 'water_tank');
const enclosureTypeArb = fc.constantFrom<StructureType>('netted_enclosure', 'shade_house', 'glasshouse');

function withStructure(name: string, type: StructureType, polygon: Point[]): Design {
  const d = baseDesign();
  d.structures.push({ id: newDesignId(), name, type, polygon });
  return d;
}

function withBed(name: string, polygon: Point[]): Design {
  const d = baseDesign();
  d.beds.push({ id: newDesignId(), name, polygon, surface: 'mulch' });
  return d;
}

const scenarioArb: fc.Arbitrary<Scenario> = fc.oneof(
  // addBed rejections
  fc.tuple(nameArb).map(([n]): Scenario => ({
    label: 'addBed duplicate',
    conflictName: n,
    run: () => addBed(withBed(n, existingPoly), { name: n, polygon: farPoly, surface: 'mulch' }, newDesignId()),
  })),
  fc.tuple(nameArb, obstacleTypeArb).map(([n, t]): Scenario => ({
    label: 'addBed vs obstacle',
    conflictName: n,
    run: () =>
      addBed(withStructure(n, t, existingPoly), { name: 'Cand', polygon: partialPoly, surface: 'gravel' }, newDesignId()),
  })),
  fc.tuple(nameArb, enclosureTypeArb).map(([n, t]): Scenario => ({
    label: 'addBed partial cover by enclosure',
    conflictName: n,
    partialCover: 'Bed',
    run: () =>
      addBed(withStructure(n, t, existingPoly), { name: 'Cand', polygon: partialPoly, surface: 'mulch' }, newDesignId()),
  })),
  fc.tuple(nameArb).map(([n]): Scenario => ({
    label: 'addBed vs bed',
    conflictName: n,
    run: () => addBed(withBed(n, existingPoly), { name: 'Cand', polygon: partialPoly, surface: 'mulch' }, newDesignId()),
  })),
  // addStructure rejections
  fc.tuple(nameArb, fc.oneof(obstacleTypeArb, enclosureTypeArb)).map(([n, t]): Scenario => ({
    label: 'addStructure duplicate',
    conflictName: n,
    run: () => addStructure(withStructure(n, 'shed', existingPoly), { name: n, type: t, polygon: farPoly }, newDesignId()),
  })),
  fc.tuple(nameArb, obstacleTypeArb).map(([n, t]): Scenario => ({
    label: 'addStructure obstacle vs bed',
    conflictName: n,
    run: () => addStructure(withBed(n, existingPoly), { name: 'Cand', type: t, polygon: partialPoly }, newDesignId()),
  })),
  fc.tuple(nameArb, enclosureTypeArb).map(([n, t]): Scenario => ({
    label: 'addStructure enclosure partial cover of bed',
    conflictName: n,
    partialCover: 'Enclosure',
    run: () => addStructure(withBed(n, existingPoly), { name: 'Cand', type: t, polygon: partialPoly }, newDesignId()),
  })),
  fc
    .tuple(nameArb, fc.oneof(obstacleTypeArb, enclosureTypeArb), fc.oneof(obstacleTypeArb, enclosureTypeArb))
    .map(([n, existing, cand]): Scenario => ({
      label: 'addStructure vs structure',
      conflictName: n,
      run: () => addStructure(withStructure(n, existing, existingPoly), { name: 'Cand', type: cand, polygon: partialPoly }, newDesignId()),
    })),
);

describe('rejection message property tests (structures and beds)', () => {
  it(
    'Feature: yard-structures-and-enclosures, Property 26: Every placement rejection message is at most 200 characters',
    () => {
      // **Validates: Requirements 7.1**
      fc.assert(
        fc.property(scenarioArb, (s) => {
          const result = s.run();
          expect(result.ok).toBe(false);
          expect(result.message!.length).toBeLessThanOrEqual(200);
        }),
        { numRuns: 200 },
      );
    },
  );

  it(
    'Feature: yard-structures-and-enclosures, Property 27: Rejection messages always name the conflicting item, truncated to fit',
    () => {
      // **Validates: Requirements 7.2**
      fc.assert(
        fc.property(scenarioArb, (s) => {
          const result = s.run();
          expect(result.ok).toBe(false);
          const msg = result.message!;
          const n = s.conflictName;
          // The fixed wording around the name is under 100 characters, so at least
          // the first 50 characters of any name always survive truncation.
          expect(msg).toContain(n.slice(0, 50));
          if (n.length <= 80) expect(msg).toContain(n);
          if (n.length > 200) {
            expect(msg.length).toBe(200);
            expect(msg).toContain('\u2026');
            expect(msg).not.toContain(n);
          }
        }),
        { numRuns: 200 },
      );
    },
  );

  it(
    'Feature: yard-structures-and-enclosures, Property 28: Partial_Cover messages always identify whether a Bed or an Enclosure is the rejected item',
    () => {
      // **Validates: Requirements 7.3**
      const partialArb = scenarioArb.filter((s) => s.partialCover !== undefined);
      fc.assert(
        fc.property(partialArb, (s) => {
          const result = s.run();
          expect(result.ok).toBe(false);
          const msg = result.message!;
          // The rejected item is named first in the message.
          expect(msg.startsWith(s.partialCover!)).toBe(true);
          expect(msg).toContain(s.partialCover!);
        }),
        { numRuns: 100 },
      );
    },
  );
});
