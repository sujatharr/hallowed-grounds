/**
 * The "My yard" fixture: a 20 m by 32 m Brisbane lot with a house, garage, new room, pool,
 * kept palms and kept gardenias. Built only with the design operations (no raw literals),
 * using fixed ids so the fixture and its docs export are stable.
 *
 * Page convention: northAngle 90, so the bottom of the page is east (street), the right is
 * north, the top is west and the left is south.
 *
 * Requirements 8.1 to 8.7, 8.15, 8.16.
 */
import {
  addArea,
  addBed,
  addStructure,
  addTree,
  addWindow,
  createDesign,
  placePlant,
  setKeep,
} from '../operations.js';
import { loadCatalogue } from '../plants/jsonPlantCatalogue.js';
import type { Design, Point } from '../types.js';

let counter = 0;
/** Fixed version-4 style UUIDs, so the fixture is the same on every run. */
const nextId = (): string => {
  counter += 1;
  return `00000000-0000-4000-8000-${counter.toString(16).padStart(12, '0')}`;
};

const box = (x0: number, x1: number, y0: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

function ok(result: { ok: true; design: Design } | { ok: false; message: string }): Design {
  if (!result.ok) throw new Error(`My yard fixture: ${result.message}`);
  return result.design;
}

function build(): Design {
  const catalogue = loadCatalogue();
  let d = createDesign(
    {
      name: 'My yard',
      postcode: '4000',
      lotBoundary: box(0, 20, 0, 32),
      northAngle: 90,
      hasPets: false,
    },
    '00000000-0000-4000-8000-000000000000',
  );

  d = ok(addStructure(d, { name: 'House', type: 'house', polygon: box(6.9, 17, 5.3, 22.9), keep: true }, nextId()));
  d = ok(addStructure(d, { name: 'Garage', type: 'garage', polygon: box(0, 6.9, 2.3, 10.6), keep: true }, nextId()));
  d = ok(addStructure(d, { name: 'Bedroom', type: 'house', polygon: box(6.9, 11.5, 22.9, 24.3) }, nextId()));
  const room = d.structures.find((s) => s.name === 'Bedroom')!;

  d = ok(addWindow(d, { name: 'Bedroom west window', structureId: room.id, position: [9.2, 24.3], facing: 'west' }, nextId()));
  d = ok(addWindow(d, { name: 'Bedroom south window', structureId: room.id, position: [6.9, 23.6], facing: 'south' }, nextId()));

  d = ok(addStructure(d, { name: 'Pool', type: 'pool', polygon: box(7.3, 16.8, 25.4, 29.4), keep: true }, nextId()));
  d = ok(addStructure(d, { name: 'Pool fence', type: 'pool_fence', polygon: box(7, 17, 25.3, 29.5), keep: true }, nextId()));

  for (const [i, x] of [2, 5, 8, 11, 14, 17].entries()) {
    d = ok(addTree(d, { name: `Palm ${i + 1}`, position: [x, 31.5], height: 3, spread: 2, kind: 'palm', keep: true }, nextId()));
  }

  d = ok(addBed(d, { name: 'Front yard bed', polygon: box(8, 14, 0.5, 3), surface: 'mulch' }, nextId()));
  const bed = d.beds.find((b) => b.name === 'Front yard bed')!;
  d = ok(placePlant(d, { bedId: bed.id, plantId: 'gardenia', position: [9.5, 1.75], keep: true }, catalogue, nextId()));
  d = ok(placePlant(d, { bedId: bed.id, plantId: 'gardenia', position: [12.5, 1.75], keep: true }, catalogue, nextId()));
  d = ok(setKeep(d, bed.id, true));

  d = ok(addArea(d, { name: 'front_yard', x: 0, y: 0, width: 20, depth: 5.3 }, nextId()));
  d = ok(addArea(d, { name: 'side_south', x: 0, y: 10.6, width: 6.5, depth: 32 - 10.6 }, nextId()));
  d = ok(addArea(d, { name: 'backyard_west', x: 6.5, y: 29.4, width: 13.5, depth: 2.6 }, nextId()));
  d = ok(addArea(d, { name: 'side_north', x: 17.4, y: 5.3, width: 2.6, depth: 28.8 - 5.3 }, nextId()));

  return d;
}

export const myYard: Design = build();

/** A fresh deep copy of the My yard fixture. */
export const buildMyYard = (): Design => structuredClone(myYard);
