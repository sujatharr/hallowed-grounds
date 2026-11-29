import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ENCLOSURE_TYPES } from '../types.js';
import type { Design, EnclosureType, Point, Structure } from '../types.js';
import { bedSunHours, TRANSMISSION } from './sunHours.js';
import { defaultAnalysisDates } from './sunPosition.js';

const TOL = 1e-9;
const YEAR = 2025;
const [SUMMER, , WINTER] = defaultAnalysisDates(YEAR) as [
  ReturnType<typeof defaultAnalysisDates>[number],
  unknown,
  ReturnType<typeof defaultAnalysisDates>[number],
];

const rect = (x: number, y: number, w: number, h: number): Point[] => [
  [x, y], [x + w, y], [x + w, y + h], [x, y + h],
];

const baseDesign = (structures: Structure[], northAngle: number, bed: Point[], enclosureId?: string): Design => ({
  id: 'd',
  name: 'd',
  postcode: '4000',
  northAngle,
  lotBoundary: rect(0, 0, 100, 100),
  structures,
  beds: [{ id: 'b1', name: 'b1', polygon: bed, surface: 'mulch', ...(enclosureId ? { enclosureId } : {}) }],
  plantPlacements: [],
});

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
  apartGap: fc.double({ min: 1, max: 5, noNaN: true }),
  apartSize: fc.double({ min: 1, max: 6, noNaN: true }),
});

const enclosure = (type: EnclosureType, polygon: Point[], height: number): Structure => ({
  id: 'enc',
  name: 'enclosure',
  type,
  polygon,
  height,
});

describe('enclosure transmission properties', () => {
  // Feature: enclosure-transmission, Property 2: An enclosure changes hours only by its transmission
  // **Validates: Requirements 2.1, 2.2**
  it('an enclosure leaves outside beds unchanged and scales enclosed beds by TRANSMISSION', () => {
    fc.assert(
      fc.property(scenarioArb, (s) => {
        const bed = rect(s.bx, s.by, s.bw, s.bh);
        const before = baseDesign(s.obstacles, s.northAngle, bed);

        // Enclosure fully containing the bed.
        const around = enclosure(
          s.type,
          rect(s.bx - s.margin, s.by - s.margin, s.bw + 2 * s.margin, s.bh + 2 * s.margin),
          s.encHeight,
        );
        const inside = baseDesign([...s.obstacles, around], s.northAngle, bed, 'enc');

        // Enclosure to the right of the bed, sharing no interior or boundary with it.
        const apart = enclosure(
          s.type,
          rect(s.bx + s.bw + s.apartGap, s.by, s.apartSize, s.apartSize),
          s.encHeight,
        );
        const outside = baseDesign([...s.obstacles, apart], s.northAngle, bed);

        for (const date of [SUMMER, WINTER]) {
          const open = bedSunHours(bed, undefined, before, date);
          expect(Math.abs(bedSunHours(bed, undefined, outside, date) - open)).toBeLessThanOrEqual(TOL);
          expect(Math.abs(bedSunHours(bed, 'enc', inside, date) - open * TRANSMISSION[s.type])).toBeLessThanOrEqual(TOL);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('a 2 m netted enclosure over a bed gives 0.9 times the open-sky hours', () => {
    const bed = rect(40, 40, 2, 2);
    const open = baseDesign([], 0, bed);
    const netted = baseDesign([enclosure('netted_enclosure', rect(39, 39, 4, 4), 2)], 0, bed, 'enc');
    for (const date of [SUMMER, WINTER]) {
      const openHours = bedSunHours(bed, undefined, open, date);
      expect(openHours).toBeGreaterThan(0);
      expect(bedSunHours(bed, 'enc', netted, date)).toBeCloseTo(openHours * 0.9, 9);
    }
  });
});
