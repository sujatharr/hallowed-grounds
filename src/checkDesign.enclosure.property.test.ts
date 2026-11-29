import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { checkDesign } from './checkDesign.js';
import type { PlantCatalogue } from './plants/types.js';
import { bedSunHours, TRANSMISSION } from './sun/sunHours.js';
import { defaultAnalysisDates } from './sun/sunPosition.js';
import { ENCLOSURE_TYPES } from './types.js';
import type { Design, EnclosureType, Point, Structure } from './types.js';

// numRuns is 20, not the usual 100: every run calls the sun engine several times, and 100 runs
// caused test timeouts on Windows.
const NUM_RUNS = 20;
const TOL = 1e-9;
const [SUMMER, , WINTER] = defaultAnalysisDates(2025) as [
  ReturnType<typeof defaultAnalysisDates>[number],
  unknown,
  ReturnType<typeof defaultAnalysisDates>[number],
];

const catalogue: PlantCatalogue = { getPlant: () => undefined, searchPlants: () => [] };

const rect = (x: number, y: number, w: number, h: number): Point[] => [
  [x, y], [x + w, y], [x + w, y + h], [x, y + h],
];

const obstacleArb: fc.Arbitrary<Structure> = fc.record({
  type: fc.constantFrom('house' as const, 'shed' as const, 'fence' as const),
  x: fc.integer({ min: 5, max: 80 }),
  y: fc.integer({ min: 5, max: 80 }),
  w: fc.integer({ min: 1, max: 12 }),
  h: fc.integer({ min: 1, max: 12 }),
  height: fc.double({ min: 0.5, max: 10, noNaN: true }),
}).map((o) => ({
  id: `o-${o.x}-${o.y}`,
  name: 'obstacle',
  type: o.type,
  polygon: rect(o.x, o.y, o.w, o.h),
  height: o.height,
}));

type Link = 'set' | 'unset' | 'dangling';

const scenarioArb = fc.record({
  obstacles: fc.array(obstacleArb, { maxLength: 3 }),
  northAngle: fc.integer({ min: 0, max: 359 }),
  bx: fc.integer({ min: 20, max: 60 }),
  by: fc.integer({ min: 20, max: 60 }),
  bw: fc.double({ min: 0.5, max: 4, noNaN: true }),
  bh: fc.double({ min: 0.5, max: 4, noNaN: true }),
  type: fc.constantFrom(...ENCLOSURE_TYPES),
  encHeight: fc.double({ min: 2, max: 6, noNaN: true }),
  margin: fc.double({ min: 0.5, max: 2, noNaN: true }),
  link: fc.constantFrom<Link>('set', 'unset', 'dangling'),
});

type Scenario = typeof scenarioArb extends fc.Arbitrary<infer T> ? T : never;

function build(s: Scenario): { design: Design; enclosureType: EnclosureType; bed: Point[]; enclosureId?: string } {
  const bed = rect(s.bx, s.by, s.bw, s.bh);
  const enclosure: Structure = {
    id: 'enc',
    name: 'enclosure',
    type: s.type,
    polygon: rect(s.bx - s.margin, s.by - s.margin, s.bw + 2 * s.margin, s.bh + 2 * s.margin),
    height: s.encHeight,
  };
  const enclosureId = s.link === 'set' ? 'enc' : s.link === 'dangling' ? 'missing' : undefined;
  const design: Design = {
    id: 'd',
    name: 'd',
    postcode: '4000',
    northAngle: s.northAngle,
    lotBoundary: rect(0, 0, 100, 100),
    structures: [...s.obstacles, enclosure],
    beds: [{ id: 'b1', name: 'b1', polygon: bed, surface: 'mulch', ...(enclosureId ? { enclosureId } : {}) }],
    plantPlacements: [],
  };
  return { design, enclosureType: s.type, bed, ...(enclosureId ? { enclosureId } : {}) };
}

describe('checkDesign enclosure result fields', () => {
  // Feature: enclosure-transmission, Property 3: Open-sky fields appear only for enclosed beds
  // **Validates: Requirements 3.1, 3.2, 3.3**
  it('open-sky fields are present exactly when enclosureId refers to an enclosure', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const { design, enclosureType } = build(s);
        const [check] = checkDesign(design, catalogue, 2025).beds;
        expect(check).toBeDefined();
        const c = check!;
        if (s.link === 'set') {
          expect(typeof c.openSkySummerHours).toBe('number');
          expect(typeof c.openSkyWinterHours).toBe('number');
          expect(c.enclosureType).toBe(enclosureType);
          expect(c.transmission).toBe(TRANSMISSION[enclosureType]);
          expect(c.transmission!).toBeGreaterThanOrEqual(0);
          expect(c.transmission!).toBeLessThanOrEqual(1);
        } else {
          expect(c.openSkySummerHours).toBeUndefined();
          expect(c.openSkyWinterHours).toBeUndefined();
          expect(c.enclosureType).toBeUndefined();
          expect(c.transmission).toBeUndefined();
          expect('openSkySummerHours' in c).toBe(false);
          expect('openSkyWinterHours' in c).toBe(false);
          expect('enclosureType' in c).toBe(false);
          expect('transmission' in c).toBe(false);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // Feature: enclosure-transmission, Property 4: Reported hours equal open-sky hours times transmission
  // **Validates: Requirements 3.4, 3.5, 3.6, 2.3**
  it('reported hours equal open-sky hours times transmission and match bedSunHours', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const { design, bed, enclosureId } = build(s);
        const c = checkDesign(design, catalogue, 2025).beds[0]!;
        expect(Math.abs(c.summerHours - bedSunHours(bed, enclosureId, design, SUMMER))).toBeLessThanOrEqual(TOL);
        expect(Math.abs(c.winterHours - bedSunHours(bed, enclosureId, design, WINTER))).toBeLessThanOrEqual(TOL);
        if (s.link === 'set') {
          const t = c.transmission!;
          expect(Math.abs(c.summerHours - c.openSkySummerHours! * t)).toBeLessThanOrEqual(TOL);
          expect(Math.abs(c.winterHours - c.openSkyWinterHours! * t)).toBeLessThanOrEqual(TOL);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
