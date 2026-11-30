// Task 6.3 (landscape-elements): failing-first tests for the new placement rules and operations.
// These fail until tasks 6.4 and 6.5 add the rules and the new exports in src/operations.ts.
// Requirements: 1.4, 2.1 to 2.19, 3.1 to 3.5, 4.1, 4.3 to 4.5, 4.7, 5.1, 5.2, 7.2, 7.4, 7.5, 7.7,
// 8.7 to 8.11, 9.1, 9.4 to 9.8, 10.5 to 10.8, 11.3, 11.4, 11.6 to 11.8, 20.4, 20.5.
//
// Note: the codebase has no bed move or resize operation. `addBed` is the single path that
// validates a bed polygon against structures (`arrange_bed` only moves plants), so the fence
// partition for beds is tested through `addBed`. Task 6.4 puts that check in `bedVsStructures`
// so any later move or resize path shares it.
import { describe, expect, it } from 'vitest';
import {
  addArea,
  addBed,
  addStructure,
  addTree,
  addWindow,
  clearPlacements,
  removeItem,
  setBedEdging,
  setKeep,
  setLouvres,
} from './operations.js';
import { MAX_MESSAGE_LENGTH } from './messages.js';
import { defaultHeightFor } from './structureHeight.js';
import type { Design, Point, StructureType } from './types.js';

const rect = (x1: number, y1: number, x2: number, y2: number): Point[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

let counter = 0;
const nid = (): string => `id-${++counter}`;

// 40 x 30 lot.
const baseDesign = (): Design => ({
  id: '11111111-1111-4111-8111-111111111111',
  name: 'Garden',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: rect(0, 0, 40, 30),
  structures: [],
  beds: [],
  plantPlacements: [],
});

type Res = { ok: true; design: Design } | { ok: false; kind: string; message: string };

function mustOk(r: Res): Design {
  if (!r.ok) throw new Error(`expected success, got ${r.kind}: ${r.message}`);
  return r.design;
}

type StructIn = {
  name: string;
  type: StructureType;
  polygon: Point[];
  height?: number;
  material?: string;
  gate?: Point;
  keep?: boolean;
};

const addS = (d: Design, input: StructIn): Res =>
  addStructure(d, input as Parameters<typeof addStructure>[1], nid()) as Res;
const addS_ok = (d: Design, input: StructIn): Design => mustOk(addS(d, input));
const addB = (d: Design, name: string, polygon: Point[]): Res =>
  addBed(d, { name, polygon, surface: 'mulch' }, nid()) as Res;

/** Asserts a rejection that names `needle`, fits the cap, and leaves the input design untouched. */
function expectRejected(d: Design, run: () => Res, needle: string): void {
  const before = structuredClone(d);
  const r = run();
  expect(r.ok).toBe(false);
  if (!r.ok) {
    expect(r.message).toContain(needle);
    expect(r.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
  }
  expect(d).toEqual(before);
}

const findS = (d: Design, name: string) => d.structures.find((s) => s.name === name)!;

// ---------------------------------------------------------------------------------------------
describe('New_Types: default height, an accepted placement, a rejected overlap', () => {
  const NEW: [StructureType, number][] = [
    ['pool', 0],
    ['pool_fence', 1.2],
    ['garage', 3],
    ['deck', 0.3],
    ['gazebo', 2.7],
    ['louvred_roof', 2.7],
    ['lawn', 0],
  ];

  it.each(NEW)('%s is stored with Effective_Height %s when no height is given (1.4)', (type, h) => {
    const d = addS_ok(baseDesign(), { name: 'X', type, polygon: rect(5, 5, 9, 9) });
    expect(findS(d, 'X').height).toBe(h);
    expect(defaultHeightFor(type)).toBe(h);
  });

  it('keeps an explicit height', () => {
    const d = addS_ok(baseDesign(), { name: 'G', type: 'garage', polygon: rect(5, 5, 9, 9), height: 4 });
    expect(findS(d, 'G').height).toBe(4);
  });

  it.each(['pool', 'garage', 'deck', 'gazebo', 'louvred_roof'] as StructureType[])(
    '%s is rejected when it overlaps a shed, naming the shed (2.1)',
    (type) => {
      const d = addS_ok(baseDesign(), { name: 'Shed', type: 'shed', polygon: rect(5, 5, 9, 9) });
      expectRejected(d, () => addS(d, { name: 'N', type, polygon: rect(8, 8, 12, 12) }), 'Shed');
    },
  );

  it.each(['pool', 'garage', 'deck', 'gazebo', 'louvred_roof'] as StructureType[])(
    '%s is rejected outside the lot and when the name is already used (2.1)',
    (type) => {
      const d = addS_ok(baseDesign(), { name: 'Shed', type: 'shed', polygon: rect(5, 5, 9, 9) });
      const before = structuredClone(d);
      expect(addS(d, { name: 'N', type, polygon: rect(38, 5, 42, 9) }).ok).toBe(false);
      const dup = addS(d, { name: 'Shed', type, polygon: rect(20, 20, 24, 24) });
      expect(dup.ok).toBe(false);
      if (!dup.ok) expect(dup.message).toContain('Shed');
      expect(d).toEqual(before);
    },
  );

  it.each(['pool', 'garage', 'deck', 'gazebo', 'louvred_roof'] as StructureType[])(
    '%s is rejected when it overlaps a bed, naming the bed (2.1)',
    (type) => {
      const d = mustOk(addB(baseDesign(), 'Herbs', rect(20, 20, 24, 24)));
      expectRejected(d, () => addS(d, { name: 'N', type, polygon: rect(22, 22, 26, 26) }), 'Herbs');
    },
  );

  it('a bed overlapping a new obstacle type is rejected, naming it', () => {
    const d = addS_ok(baseDesign(), { name: 'Garage', type: 'garage', polygon: rect(5, 5, 9, 9) });
    expectRejected(d, () => addB(d, 'B', rect(8, 8, 12, 12)), 'Garage');
  });
});

// ---------------------------------------------------------------------------------------------
describe('Pool rules (2.2, 2.3)', () => {
  it('rejects a pool overlapping a house and names the house', () => {
    const d = addS_ok(baseDesign(), { name: 'Home', type: 'house', polygon: rect(5, 5, 15, 15) });
    expectRejected(d, () => addS(d, { name: 'Pool', type: 'pool', polygon: rect(14, 14, 18, 18) }), 'Home');
  });

  it('rejects any other structure overlapping a pool and names the pool', () => {
    const d = addS_ok(baseDesign(), { name: 'Lap Pool', type: 'pool', polygon: rect(5, 5, 9, 9) });
    for (const type of ['shed', 'deck', 'patio', 'gazebo', 'garage'] as StructureType[]) {
      expectRejected(d, () => addS(d, { name: 'N', type, polygon: rect(8, 8, 12, 12) }), 'Lap Pool');
    }
  });

  it('rejects a path overlapping a pool', () => {
    const d = addS_ok(baseDesign(), { name: 'Lap Pool', type: 'pool', polygon: rect(5, 5, 9, 9) });
    expectRejected(d, () => addS(d, { name: 'P', type: 'path', polygon: rect(8, 8, 12, 12) }), 'Lap Pool');
  });

  it('rejects a pool overlapping a pool', () => {
    const d = addS_ok(baseDesign(), { name: 'Pool A', type: 'pool', polygon: rect(5, 5, 9, 9) });
    expectRejected(d, () => addS(d, { name: 'Pool B', type: 'pool', polygon: rect(8, 8, 12, 12) }), 'Pool A');
  });

  it('accepts a pool that only touches another structure along an edge', () => {
    const d = addS_ok(baseDesign(), { name: 'Shed', type: 'shed', polygon: rect(5, 5, 9, 9) });
    expect(addS(d, { name: 'Pool', type: 'pool', polygon: rect(9, 5, 13, 9) }).ok).toBe(true);
  });

  it('accepts a pool fully inside an existing pool fence (fence exemption)', () => {
    const d = addS_ok(baseDesign(), { name: 'Fence', type: 'pool_fence', polygon: rect(10, 10, 20, 20) });
    expect(addS(d, { name: 'Pool', type: 'pool', polygon: rect(12, 12, 16, 16) }).ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
describe('Pool fence: lot, name, pool containment (2.4, 2.5)', () => {
  it('rejects a fence outside the lot', () => {
    const d = baseDesign();
    expectRejected(d, () => addS(d, { name: 'F', type: 'pool_fence', polygon: rect(35, 5, 45, 15) }), 'lot');
  });

  it('rejects a duplicate fence name, naming it, and checks lot containment before the name', () => {
    const d = addS_ok(baseDesign(), { name: 'Fence', type: 'pool_fence', polygon: rect(10, 10, 20, 20) });
    expectRejected(d, () => addS(d, { name: 'Fence', type: 'pool_fence', polygon: rect(25, 10, 30, 15) }), 'Fence');
    const r = addS(d, { name: 'Fence', type: 'pool_fence', polygon: rect(35, 5, 45, 15) });
    expect(!r.ok && r.kind).toBe('outside_lot');
  });

  it('accepts a fence that fully contains its pool and stores both', () => {
    let d = addS_ok(baseDesign(), { name: 'Pool', type: 'pool', polygon: rect(12, 12, 16, 16) });
    d = addS_ok(d, { name: 'Fence', type: 'pool_fence', polygon: rect(10, 10, 20, 20) });
    expect(d.structures.map((s) => s.type)).toEqual(['pool', 'pool_fence']);
    expect(findS(d, 'Fence').height).toBe(1.2);
  });

  it('rejects a fence that only partly covers a pool, naming the pool and saying it must contain it', () => {
    const d = addS_ok(baseDesign(), { name: 'Big Pool', type: 'pool', polygon: rect(12, 12, 16, 16) });
    const r = addS(d, { name: 'F', type: 'pool_fence', polygon: rect(14, 10, 24, 20) });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain('Big Pool');
      expect(r.message.toLowerCase()).toContain('fully contain');
      expect(r.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
    }
  });

  it('accepts a fence that only touches a pool along an edge (no interior overlap)', () => {
    const d = addS_ok(baseDesign(), { name: 'Pool', type: 'pool', polygon: rect(12, 12, 16, 16) });
    expect(addS(d, { name: 'F', type: 'pool_fence', polygon: rect(16, 10, 24, 20) }).ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
describe('Pool fence partition for add_structure (2.6, 2.7, 2.8)', () => {
  const fenced = (): Design =>
    addS_ok(baseDesign(), { name: 'Fence', type: 'pool_fence', polygon: rect(10, 10, 20, 20) });

  it('accepts a structure fully inside the fence', () => {
    const d = addS_ok(fenced(), { name: 'Seat', type: 'seating', polygon: rect(17, 12, 19, 14) });
    expect(findS(d, 'Seat')).toBeDefined();
  });

  it('accepts a structure fully outside the fence', () => {
    expect(addS(fenced(), { name: 'Shed', type: 'shed', polygon: rect(25, 5, 29, 9) }).ok).toBe(true);
  });

  it('rejects a structure that crosses the fence line, naming the fence', () => {
    const d = fenced();
    expectRejected(d, () => addS(d, { name: 'Shed', type: 'shed', polygon: rect(18, 12, 22, 16) }), 'Fence');
  });

  it('rejects a new fence that crosses an existing structure, naming the structure', () => {
    const d = addS_ok(baseDesign(), { name: 'Shed', type: 'shed', polygon: rect(18, 12, 22, 16) });
    expectRejected(d, () => addS(d, { name: 'F', type: 'pool_fence', polygon: rect(10, 10, 20, 20) }), 'Shed');
  });

  it('accepts a new fence around a structure that lies fully inside it', () => {
    const d = addS_ok(baseDesign(), { name: 'Seat', type: 'seating', polygon: rect(17, 12, 19, 14) });
    expect(addS(d, { name: 'F', type: 'pool_fence', polygon: rect(10, 10, 20, 20) }).ok).toBe(true);
  });

  it('rejects a new fence that crosses an existing bed, naming the bed', () => {
    const d = mustOk(addB(baseDesign(), 'Herbs', rect(18, 18, 22, 22)));
    expectRejected(d, () => addS(d, { name: 'F', type: 'pool_fence', polygon: rect(10, 10, 20, 20) }), 'Herbs');
  });

  it('accepts a new fence around a bed that lies fully inside it', () => {
    const d = mustOk(addB(baseDesign(), 'Herbs', rect(17, 17, 19, 19)));
    expect(addS(d, { name: 'F', type: 'pool_fence', polygon: rect(10, 10, 20, 20) }).ok).toBe(true);
  });

  it('still rejects an obstacle overlapping another obstacle inside the fence', () => {
    const d = addS_ok(fenced(), { name: 'Seat', type: 'seating', polygon: rect(17, 12, 19, 14) });
    expectRejected(d, () => addS(d, { name: 'Shed', type: 'shed', polygon: rect(18, 13, 19.5, 14.5) }), 'Seat');
  });
});

describe('Pool fence partition for beds (2.18, 2.19)', () => {
  const fenced = (): Design =>
    addS_ok(baseDesign(), { name: 'Fence', type: 'pool_fence', polygon: rect(10, 10, 20, 20) });

  it('add_bed: accepts a bed fully inside the fence polygon', () => {
    const d = mustOk(addB(fenced(), 'Inner', rect(17, 17, 19, 19)));
    expect(d.beds.map((b) => b.name)).toEqual(['Inner']);
  });

  it('add_bed: accepts a bed fully outside the fence', () => {
    expect(addB(fenced(), 'Outer', rect(25, 5, 29, 9)).ok).toBe(true);
  });

  it('add_bed: rejects a bed crossing the fence line, naming the fence, design unchanged', () => {
    const d = fenced();
    expectRejected(d, () => addB(d, 'Cross', rect(18, 18, 22, 22)), 'Fence');
  });

  it('add_bed: a crossing bed names the fence, not another structure, even with a long fence name', () => {
    const long = 'F'.repeat(300);
    const d = addS_ok(baseDesign(), { name: long, type: 'pool_fence', polygon: rect(10, 10, 20, 20) });
    const r = addB(d, 'Cross', rect(18, 18, 22, 22));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain('FFFF');
      expect(r.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
    }
  });

  it('add_bed: a bed inside the fence is still rejected when it overlaps a pool, naming the pool', () => {
    let d = addS_ok(baseDesign(), { name: 'Pool', type: 'pool', polygon: rect(12, 12, 16, 16) });
    d = addS_ok(d, { name: 'Fence', type: 'pool_fence', polygon: rect(10, 10, 20, 20) });
    expectRejected(d, () => addB(d, 'Wet', rect(15, 15, 18, 18)), 'Pool');
  });

  it('a bed that wraps the whole fence is a crossing (fence inside the bed) and is rejected', () => {
    const d = fenced();
    expectRejected(d, () => addB(d, 'Huge', rect(8, 8, 22, 22)), 'Fence');
  });
});

// ---------------------------------------------------------------------------------------------
describe('Pool fence gate (3.1 to 3.3, 3.5)', () => {
  it('stores an explicit gate point on the fence line', () => {
    const d = addS_ok(baseDesign(), { name: 'F', type: 'pool_fence', polygon: rect(10, 10, 20, 20), gate: [12, 10] });
    expect(findS(d, 'F').gate).toEqual([12, 10]);
  });

  it('defaults the gate to the midpoint of the first polygon edge', () => {
    const d = addS_ok(baseDesign(), { name: 'F', type: 'pool_fence', polygon: rect(10, 10, 20, 20) });
    expect(findS(d, 'F').gate).toEqual([15, 10]);
  });

  it('accepts a gate within 0.05 m of the fence line and rejects one beyond it', () => {
    const near = addS(baseDesign(), { name: 'F', type: 'pool_fence', polygon: rect(10, 10, 20, 20), gate: [12, 10.04] });
    expect(near.ok).toBe(true);
    const d = baseDesign();
    const r = addS(d, { name: 'F', type: 'pool_fence', polygon: rect(10, 10, 20, 20), gate: [12, 10.06] });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message.toLowerCase()).toContain('fence line');
    expect(d).toEqual(baseDesign());
  });

  it('rejects a gate in the middle of the fenced area', () => {
    const d = baseDesign();
    expectRejected(d, () => addS(d, { name: 'F', type: 'pool_fence', polygon: rect(10, 10, 20, 20), gate: [15, 15] }), 'gate');
  });

  it('removing a pool fence leaves the pool unchanged', () => {
    let d = addS_ok(baseDesign(), { name: 'Pool', type: 'pool', polygon: rect(12, 12, 16, 16) });
    d = addS_ok(d, { name: 'F', type: 'pool_fence', polygon: rect(10, 10, 20, 20) });
    const poolBefore = structuredClone(findS(d, 'Pool'));
    const after = mustOk(removeItem(d, findS(d, 'F').id) as Res);
    expect(after.structures).toEqual([poolBefore]);
  });
});

// ---------------------------------------------------------------------------------------------
describe.each(['gazebo', 'louvred_roof'] as StructureType[])('Roofed structure exceptions: %s (2.9 to 2.11)', (roof) => {
  it.each(['patio', 'deck', 'path'] as StructureType[])('may overlap an existing %s', (under) => {
    const d = addS_ok(baseDesign(), { name: 'Under', type: under, polygon: rect(5, 5, 11, 11) });
    expect(addS(d, { name: 'Roof', type: roof, polygon: rect(8, 8, 14, 14) }).ok).toBe(true);
  });

  it.each(['patio', 'deck', 'path'] as StructureType[])('an existing %s may be added over the roof', (under) => {
    const d = addS_ok(baseDesign(), { name: 'Roof', type: roof, polygon: rect(8, 8, 14, 14) });
    expect(addS(d, { name: 'Under', type: under, polygon: rect(5, 5, 11, 11) }).ok).toBe(true);
  });

  it.each(['house', 'shed', 'garage', 'seating', 'water_tank', 'fence', 'compost_bin'] as StructureType[])(
    'is rejected over a %s, naming it',
    (other) => {
      const d = addS_ok(baseDesign(), { name: 'Other', type: other, polygon: rect(5, 5, 11, 11) });
      expectRejected(d, () => addS(d, { name: 'Roof', type: roof, polygon: rect(8, 8, 14, 14) }), 'Other');
    },
  );

  it.each(['house', 'shed', 'garage', 'seating', 'water_tank'] as StructureType[])(
    'rejects a %s added over the roof, naming the roof',
    (other) => {
      const d = addS_ok(baseDesign(), { name: 'Roof', type: roof, polygon: rect(8, 8, 14, 14) });
      expectRejected(d, () => addS(d, { name: 'Other', type: other, polygon: rect(5, 5, 11, 11) }), 'Roof');
    },
  );

  it('is rejected over a pool, naming the pool', () => {
    const d = addS_ok(baseDesign(), { name: 'Pool', type: 'pool', polygon: rect(5, 5, 11, 11) });
    expectRejected(d, () => addS(d, { name: 'Roof', type: roof, polygon: rect(8, 8, 14, 14) }), 'Pool');
  });

  it('is rejected over an enclosure', () => {
    const d = addS_ok(baseDesign(), { name: 'Glass', type: 'glasshouse', polygon: rect(5, 5, 11, 11) });
    expectRejected(d, () => addS(d, { name: 'Roof', type: roof, polygon: rect(8, 8, 14, 14) }), 'Glass');
  });
});

// ---------------------------------------------------------------------------------------------
describe('Lawn rules (2.12 to 2.14)', () => {
  it('accepts a lawn that overlaps a bed, a house and a pool', () => {
    let d = addS_ok(baseDesign(), { name: 'Home', type: 'house', polygon: rect(5, 5, 11, 11) });
    d = addS_ok(d, { name: 'Pool', type: 'pool', polygon: rect(20, 20, 24, 24) });
    d = mustOk(addB(d, 'Herbs', rect(14, 5, 16, 7)));
    d = addS_ok(d, { name: 'Lawn', type: 'lawn', polygon: rect(1, 1, 30, 29) });
    expect(findS(d, 'Lawn').type).toBe('lawn');
  });

  it('accepts a bed on top of an existing lawn, and a lawn partly covering a bed', () => {
    let d = addS_ok(baseDesign(), { name: 'Lawn', type: 'lawn', polygon: rect(1, 1, 30, 29) });
    d = mustOk(addB(d, 'Herbs', rect(14, 5, 16, 7)));
    expect(d.beds).toHaveLength(1);
    expect(addS(d, { name: 'Lawn 2', type: 'lawn', polygon: rect(15, 6, 25, 15) }).ok).toBe(true);
  });

  it('accepts overlapping lawns', () => {
    const d = addS_ok(baseDesign(), { name: 'L1', type: 'lawn', polygon: rect(1, 1, 20, 20) });
    expect(addS(d, { name: 'L2', type: 'lawn', polygon: rect(10, 10, 30, 29) }).ok).toBe(true);
  });

  it('accepts a structure and a pool fence crossing a lawn', () => {
    const d = addS_ok(baseDesign(), { name: 'Lawn', type: 'lawn', polygon: rect(1, 1, 30, 29) });
    expect(addS(d, { name: 'Shed', type: 'shed', polygon: rect(5, 5, 9, 9) }).ok).toBe(true);
    expect(addS(d, { name: 'Fence', type: 'pool_fence', polygon: rect(10, 10, 20, 20) }).ok).toBe(true);
  });

  it('rejects a lawn outside the lot with the lot-containment message', () => {
    const d = baseDesign();
    const r = addS(d, { name: 'Lawn', type: 'lawn', polygon: rect(30, 5, 45, 15) });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('outside_lot');
      expect(r.message).toContain('lot boundary');
    }
    expect(d).toEqual(baseDesign());
  });

  it('rejects a lawn whose name matches another structure', () => {
    const d = addS_ok(baseDesign(), { name: 'Shed', type: 'shed', polygon: rect(5, 5, 9, 9) });
    const r = addS(d, { name: 'Shed', type: 'lawn', polygon: rect(20, 20, 24, 24) });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('duplicate_name');
      expect(r.message).toContain('Shed');
    }
  });

  it('does not let an existing lawn block a later structure of the same name check (name still unique)', () => {
    const d = addS_ok(baseDesign(), { name: 'Lawn', type: 'lawn', polygon: rect(1, 1, 30, 29) });
    expect(addS(d, { name: 'Lawn', type: 'shed', polygon: rect(5, 5, 9, 9) }).ok).toBe(false);
  });
});

// ---------------------------------------------------------------------------------------------
describe('Path material and louvre state defaults (4.1, 5.1, 5.2)', () => {
  it('defaults a path material to pavers', () => {
    const d = addS_ok(baseDesign(), { name: 'P', type: 'path', polygon: rect(5, 5, 7, 12) });
    expect(findS(d, 'P').material).toBe('pavers');
  });

  it.each(['pavers', 'gravel', 'stepping_stones', 'concrete'])('keeps the explicit material %s', (m) => {
    const d = addS_ok(baseDesign(), { name: 'P', type: 'path', polygon: rect(5, 5, 7, 12), material: m });
    expect(findS(d, 'P').material).toBe(m);
  });

  it('does not add a material to other types', () => {
    const d = addS_ok(baseDesign(), { name: 'S', type: 'shed', polygon: rect(5, 5, 9, 9) });
    expect(Object.hasOwn(findS(d, 'S'), 'material')).toBe(false);
  });

  it('starts a new louvred roof open', () => {
    const d = addS_ok(baseDesign(), { name: 'R', type: 'louvred_roof', polygon: rect(5, 5, 9, 9) });
    expect(findS(d, 'R').louvreState).toBe('open');
  });

  it('does not give other types a louvre state', () => {
    const d = addS_ok(baseDesign(), { name: 'G', type: 'gazebo', polygon: rect(5, 5, 9, 9) });
    expect(Object.hasOwn(findS(d, 'G'), 'louvreState')).toBe(false);
  });

  it('stores keep on a new structure when asked', () => {
    const d = addS_ok(baseDesign(), { name: 'S', type: 'shed', polygon: rect(5, 5, 9, 9), keep: true });
    expect(findS(d, 'S').keep).toBe(true);
  });

  it('paths may still overlap beds and the house', () => {
    let d = addS_ok(baseDesign(), { name: 'Home', type: 'house', polygon: rect(5, 5, 11, 11) });
    d = mustOk(addB(d, 'Herbs', rect(20, 5, 24, 9)));
    expect(addS(d, { name: 'P', type: 'path', polygon: rect(10, 8, 22, 9.5) }).ok).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
describe('setLouvres (4.3 to 4.5, 4.7)', () => {
  const withRoof = (): Design => addS_ok(baseDesign(), { name: 'Roof', type: 'louvred_roof', polygon: rect(5, 5, 9, 9) });

  it('closes and reopens a louvred roof, changing nothing else', () => {
    const d = withRoof();
    const closed = mustOk(setLouvres(d, findS(d, 'Roof').id, 'closed') as Res);
    expect(findS(closed, 'Roof').louvreState).toBe('closed');
    expect({ ...findS(closed, 'Roof'), louvreState: 'open' }).toEqual(findS(d, 'Roof'));
    const open = mustOk(setLouvres(closed, findS(d, 'Roof').id, 'open') as Res);
    expect(open).toEqual(d);
  });

  it('is idempotent', () => {
    const d = withRoof();
    const once = mustOk(setLouvres(d, findS(d, 'Roof').id, 'closed') as Res);
    const twice = mustOk(setLouvres(once, findS(d, 'Roof').id, 'closed') as Res);
    expect(twice).toEqual(once);
    expect(mustOk(setLouvres(d, findS(d, 'Roof').id, 'open') as Res)).toEqual(d);
  });

  it('treats a roof with no stored state as open', () => {
    const d = withRoof();
    delete d.structures[0]!.louvreState;
    const r = setLouvres(d, d.structures[0]!.id, 'open') as Res;
    expect(r.ok).toBe(true);
  });

  it('returns not_a_louvred_roof naming the structure for another type', () => {
    const d = addS_ok(baseDesign(), { name: 'My Shed', type: 'shed', polygon: rect(5, 5, 9, 9) });
    const r = setLouvres(d, findS(d, 'My Shed').id, 'closed') as Res;
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('not_a_louvred_roof');
      expect(r.message).toContain('My Shed');
      expect(r.message).toContain('louvred roof');
    }
  });

  it('returns item_not_found for an unknown id', () => {
    const r = setLouvres(withRoof(), 'nope', 'closed') as Res;
    expect(!r.ok && r.kind).toBe('item_not_found');
  });
});

// ---------------------------------------------------------------------------------------------
describe('setBedEdging (7.2, 7.4, 7.5, 7.7)', () => {
  const withBed = (): Design => mustOk(addB(baseDesign(), 'Herbs', rect(5, 5, 9, 9)));

  it('stores edging and changes nothing else', () => {
    const d = withBed();
    const next = mustOk(setBedEdging(d, d.beds[0]!.id, 'brick') as Res);
    expect(next.beds[0]!.edging).toBe('brick');
    expect({ ...next.beds[0]!, edging: undefined }).toEqual({ ...d.beds[0]!, edging: undefined });
    expect({ ...next, beds: [] }).toEqual({ ...d, beds: [] });
  });

  it.each(['none', 'steel', 'brick', 'timber', 'stone'] as const)('accepts %s', (e) => {
    const d = withBed();
    expect(mustOk(setBedEdging(d, d.beds[0]!.id, e) as Res).beds[0]!.edging).toBe(e);
  });

  it('is idempotent', () => {
    const d = withBed();
    const once = mustOk(setBedEdging(d, d.beds[0]!.id, 'stone') as Res);
    expect(mustOk(setBedEdging(once, d.beds[0]!.id, 'stone') as Res)).toEqual(once);
  });

  it('returns bed_not_found for an unknown bed', () => {
    const r = setBedEdging(withBed(), 'nope', 'brick') as Res;
    expect(!r.ok && r.kind).toBe('bed_not_found');
  });
});

// ---------------------------------------------------------------------------------------------
describe('addTree (8.7 to 8.11)', () => {
  const tree = (name: string, position: Point, extra: Record<string, unknown> = {}) => ({
    name,
    position,
    height: 6,
    spread: 4,
    kind: 'broadleaf' as const,
    ...extra,
  });
  const addT = (d: Design, input: ReturnType<typeof tree>): Res => addTree(d, input, nid()) as Res;

  it('stores a tree with castsShade true and keep when asked', () => {
    const d = mustOk(addT(baseDesign(), tree('Fig', [20, 20], { keep: true })));
    expect(d.trees).toHaveLength(1);
    expect(d.trees![0]).toMatchObject({
      name: 'Fig', position: [20, 20], height: 6, spread: 4, kind: 'broadleaf', castsShade: true, keep: true,
    });
    expect(typeof d.trees![0]!.id).toBe('string');
  });

  it('rejects a position outside the lot, naming the lot boundary', () => {
    const d = baseDesign();
    expectRejected(d, () => addT(d, tree('Fig', [45, 20])), 'lot boundary');
  });

  it('rejects a position inside a structure that is not lawn, patio, deck, path or pool_fence', () => {
    for (const type of ['house', 'shed', 'pool', 'garage', 'gazebo', 'water_tank'] as StructureType[]) {
      const d = addS_ok(baseDesign(), { name: 'Blocker', type, polygon: rect(10, 10, 16, 16) });
      expectRejected(d, () => addT(d, tree('Fig', [13, 13])), 'Blocker');
    }
  });

  it.each(['lawn', 'patio', 'deck', 'path', 'pool_fence'] as StructureType[])('accepts a position inside a %s', (type) => {
    const d = addS_ok(baseDesign(), { name: 'Ground', type, polygon: rect(10, 10, 16, 16) });
    expect(addT(d, tree('Fig', [13, 13])).ok).toBe(true);
  });

  it('accepts a canopy that extends over a structure, a bed and the lot edge', () => {
    let d = addS_ok(baseDesign(), { name: 'Home', type: 'house', polygon: rect(10, 10, 16, 16) });
    d = mustOk(addB(d, 'Herbs', rect(2, 2, 4, 4)));
    expect(addT(d, tree('Near house', [8, 13], { spread: 10 })).ok).toBe(true);
    expect(addT(d, tree('Near bed', [5, 3], { spread: 8 })).ok).toBe(true);
    expect(addT(d, tree('Edge', [1, 20], { spread: 8 })).ok).toBe(true);
  });

  it('rejects a duplicate tree name, saying it is used by a tree', () => {
    const d = mustOk(addT(baseDesign(), tree('Fig', [20, 20])));
    const before = structuredClone(d);
    const r = addT(d, tree('Fig', [25, 25]));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain('Fig');
      expect(r.message.toLowerCase()).toContain('tree');
    }
    expect(d).toEqual(before);
  });

  it('removing a tree changes nothing else', () => {
    let d = addS_ok(baseDesign(), { name: 'Shed', type: 'shed', polygon: rect(5, 5, 9, 9) });
    const base = structuredClone(d);
    d = mustOk(addT(d, tree('Fig', [20, 20])));
    const after = mustOk(removeItem(d, d.trees![0]!.id) as Res);
    expect(after.trees ?? []).toEqual([]);
    expect({ ...after, trees: undefined }).toEqual({ ...base, trees: undefined });
  });
});

// ---------------------------------------------------------------------------------------------
describe('addArea (10.5 to 10.8)', () => {
  const addA = (d: Design, name: string, x: number, y: number, width: number, depth: number): Res =>
    addArea(d, { name, x, y, width, depth }, nid()) as Res;

  it('stores an area inside the lot', () => {
    const d = mustOk(addA(baseDesign(), 'backyard', 0, 0, 20, 10));
    expect(d.areas![0]).toMatchObject({ name: 'backyard', x: 0, y: 0, width: 20, depth: 10 });
  });

  it('accepts an area that exactly fills the lot', () => {
    expect(addA(baseDesign(), 'all', 0, 0, 40, 30).ok).toBe(true);
  });

  it('rejects an area not contained in the lot, naming the lot boundary', () => {
    const d = baseDesign();
    expectRejected(d, () => addA(d, 'big', 30, 20, 20, 20), 'lot boundary');
    expectRejected(d, () => addA(d, 'neg', -1, 0, 5, 5), 'lot boundary');
  });

  it('rejects a duplicate area name, saying it is used by an area', () => {
    const d = mustOk(addA(baseDesign(), 'backyard', 0, 0, 10, 10));
    const before = structuredClone(d);
    const r = addA(d, 'backyard', 20, 20, 5, 5);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain('backyard');
      expect(r.message.toLowerCase()).toContain('area');
    }
    expect(d).toEqual(before);
  });

  it('accepts areas that overlap', () => {
    const d = mustOk(addA(baseDesign(), 'a', 0, 0, 20, 20));
    expect(addA(d, 'b', 10, 10, 20, 20).ok).toBe(true);
  });

  it('removing an area changes nothing else', () => {
    let d = addS_ok(baseDesign(), { name: 'Shed', type: 'shed', polygon: rect(5, 5, 9, 9) });
    const base = structuredClone(d);
    d = mustOk(addA(d, 'a', 0, 0, 20, 20));
    const after = mustOk(removeItem(d, d.areas![0]!.id) as Res);
    expect(after.areas ?? []).toEqual([]);
    expect({ ...after, areas: undefined }).toEqual({ ...base, areas: undefined });
  });
});

// ---------------------------------------------------------------------------------------------
describe('addWindow (11.3, 11.4, 11.6 to 11.8)', () => {
  const withHouse = (): Design => addS_ok(baseDesign(), { name: 'Home', type: 'house', polygon: rect(10, 10, 20, 20) });
  const addWin = (d: Design, name: string, structureId: string, position: Point): Res =>
    addWindow(d, { name, structureId, position, facing: 'north' }, nid()) as Res;

  it('stores a window on a house wall', () => {
    const d = withHouse();
    const next = mustOk(addWin(d, 'Bedroom', findS(d, 'Home').id, [10, 14]));
    expect(next.windows![0]).toMatchObject({
      name: 'Bedroom', structureId: findS(d, 'Home').id, position: [10, 14], facing: 'north',
    });
  });

  it('accepts a point within 0.05 m of the wall and rejects one beyond it', () => {
    const d = withHouse();
    const id = findS(d, 'Home').id;
    expect(addWin(d, 'Near', id, [9.96, 14]).ok).toBe(true);
    const r = addWin(d, 'Far', id, [9.9, 14]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message.toLowerCase()).toContain('wall');
  });

  it('rejects a point in the middle of the house', () => {
    const d = withHouse();
    expectRejected(d, () => addWin(d, 'Mid', findS(d, 'Home').id, [15, 15]), 'wall');
  });

  it('rejects a structure that is not a house, saying windows go on a house', () => {
    const d = addS_ok(withHouse(), { name: 'Shed', type: 'shed', polygon: rect(25, 5, 29, 9) });
    const r = addWin(d, 'W', findS(d, 'Shed').id, [25, 7]);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message.toLowerCase()).toContain('house');
  });

  it('rejects an unknown structure id', () => {
    const d = withHouse();
    expect(addWin(d, 'W', 'nope', [10, 14]).ok).toBe(false);
  });

  it('rejects a duplicate window name, saying it is used by a window', () => {
    const d0 = withHouse();
    const d = mustOk(addWin(d0, 'Bedroom', findS(d0, 'Home').id, [10, 14]));
    const before = structuredClone(d);
    const r = addWin(d, 'Bedroom', findS(d0, 'Home').id, [10, 16]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain('Bedroom');
      expect(r.message.toLowerCase()).toContain('window');
    }
    expect(d).toEqual(before);
  });

  it('removing a window changes nothing else', () => {
    const d0 = withHouse();
    const d = mustOk(addWin(d0, 'Bedroom', findS(d0, 'Home').id, [10, 14]));
    const after = mustOk(removeItem(d, d.windows![0]!.id) as Res);
    expect(after.windows ?? []).toEqual([]);
    expect({ ...after, windows: undefined }).toEqual({ ...d, windows: undefined });
  });

  it('removing a house removes its windows and keeps the other house windows', () => {
    let d = withHouse();
    d = addS_ok(d, { name: 'Annex', type: 'house', polygon: rect(25, 5, 30, 10) });
    d = mustOk(addWin(d, 'W1', findS(d, 'Home').id, [10, 14]));
    d = mustOk(addWin(d, 'W2', findS(d, 'Annex').id, [25, 7]));
    const after = mustOk(removeItem(d, findS(d, 'Home').id) as Res);
    expect(after.windows!.map((w) => w.name)).toEqual(['W2']);
    expect(after.structures.map((s) => s.name)).toEqual(['Annex']);
  });
});

// ---------------------------------------------------------------------------------------------
describe('setKeep, item_kept guard and clearPlacements (9.4 to 9.8)', () => {
  const full = (): Design => {
    let d = addS_ok(baseDesign(), { name: 'Shed', type: 'shed', polygon: rect(5, 5, 9, 9) });
    d = mustOk(addB(d, 'Herbs', rect(20, 20, 26, 26)));
    d = mustOk(addTree(d, { name: 'Fig', position: [30, 5], height: 6, spread: 4, kind: 'broadleaf' }, nid()) as Res);
    const bedId = d.beds[0]!.id;
    d = {
      ...d,
      plantPlacements: [
        { id: 'pl-1', plantId: 'x', bedId, position: [21, 21], spread: 1 },
        { id: 'pl-2', plantId: 'x', bedId, position: [24, 24], spread: 1 },
      ],
    };
    return d;
  };

  it('sets keep on a placement, tree, structure and bed', () => {
    const d = full();
    const ids = ['pl-1', d.trees![0]!.id, d.structures[0]!.id, d.beds[0]!.id];
    let cur = d;
    for (const id of ids) cur = mustOk(setKeep(cur, id, true) as Res);
    expect(cur.plantPlacements[0]!.keep).toBe(true);
    expect(cur.trees![0]!.keep).toBe(true);
    expect(cur.structures[0]!.keep).toBe(true);
    expect(cur.beds[0]!.keep).toBe(true);
    expect(cur.plantPlacements[1]!.keep).toBeUndefined();
  });

  it('clears keep again', () => {
    const d = mustOk(setKeep(full(), 'pl-1', true) as Res);
    const off = mustOk(setKeep(d, 'pl-1', false) as Res);
    expect(off.plantPlacements[0]!.keep).not.toBe(true);
  });

  it('is idempotent', () => {
    const d = mustOk(setKeep(full(), 'pl-1', true) as Res);
    expect(mustOk(setKeep(d, 'pl-1', true) as Res)).toEqual(d);
    const base = full();
    expect(mustOk(setKeep(base, 'pl-1', false) as Res)).toEqual(base);
  });

  it('returns item_not_found for an unknown id', () => {
    const r = setKeep(full(), 'nope', true) as Res;
    expect(!r.ok && r.kind).toBe('item_not_found');
  });

  it('removeItem refuses a kept tree, structure, bed and placement, naming the item, design unchanged', () => {
    const base = full();
    const cases: [string, string][] = [
      [base.trees![0]!.id, 'Fig'],
      [base.structures[0]!.id, 'Shed'],
      [base.beds[0]!.id, 'Herbs'],
    ];
    for (const [id, name] of cases) {
      const kept = mustOk(setKeep(base, id, true) as Res);
      const before = structuredClone(kept);
      const r = removeItem(kept, id) as Res;
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.kind).toBe('item_kept');
        expect(r.message).toContain(name);
        expect(r.message).toContain('set_keep');
        expect(r.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
      }
      expect(kept).toEqual(before);
    }
    const keptPlant = mustOk(setKeep(base, 'pl-1', true) as Res);
    const rp = removeItem(keptPlant, 'pl-1') as Res;
    expect(!rp.ok && rp.kind).toBe('item_kept');
  });

  it('removeItem allows removing the item once keep is cleared', () => {
    const base = full();
    const id = base.trees![0]!.id;
    const kept = mustOk(setKeep(base, id, true) as Res);
    const cleared = mustOk(setKeep(kept, id, false) as Res);
    expect((removeItem(cleared, id) as Res).ok).toBe(true);
  });

  it('removeItem refuses a bed that holds a kept plant, naming the plant placement', () => {
    const d = mustOk(setKeep(full(), 'pl-2', true) as Res);
    const before = structuredClone(d);
    const r = removeItem(d, d.beds[0]!.id) as Res;
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('item_kept');
      expect(r.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
    }
    expect(d).toEqual(before);
  });

  it('removeItem still removes an unkept bed with its placements', () => {
    const d = full();
    const r = mustOk(removeItem(d, d.beds[0]!.id) as Res);
    expect(r.beds).toEqual([]);
    expect(r.plantPlacements).toEqual([]);
  });

  it('clearPlacements keeps exactly the kept placements', () => {
    const d = mustOk(setKeep(full(), 'pl-2', true) as Res);
    const r = clearPlacements(d);
    expect(r.ok).toBe(true);
    expect(r.design.plantPlacements.map((p) => p.id)).toEqual(['pl-2']);
    expect(r.design.beds).toEqual(d.beds);
    expect(r.design.structures).toEqual(d.structures);
  });

  it('clearPlacements removes everything when nothing is kept', () => {
    expect(clearPlacements(full()).design.plantPlacements).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------------
describe('Rejection messages stay within MAX_MESSAGE_LENGTH (2.17, 20.4)', () => {
  const long = 'N'.repeat(300);

  it('pool, fence, roof and fence-crossing rejections truncate long names', () => {
    let d = addS_ok(baseDesign(), { name: long, type: 'pool', polygon: rect(12, 12, 16, 16) });
    const msgs: string[] = [];
    const collect = (r: Res) => {
      expect(r.ok).toBe(false);
      if (!r.ok) msgs.push(r.message);
    };
    collect(addS(d, { name: 'S', type: 'shed', polygon: rect(14, 14, 18, 18) }));
    collect(addS(d, { name: 'F', type: 'pool_fence', polygon: rect(14, 10, 24, 20) }));
    d = addS_ok(baseDesign(), { name: long, type: 'house', polygon: rect(10, 10, 14, 14) });
    collect(addS(d, { name: 'R', type: 'gazebo', polygon: rect(12, 12, 16, 16) }));
    collect(addS(d, { name: 'R', type: 'louvred_roof', polygon: rect(12, 12, 16, 16) }));
    d = addS_ok(baseDesign(), { name: long, type: 'pool_fence', polygon: rect(10, 10, 20, 20) });
    collect(addS(d, { name: 'S', type: 'shed', polygon: rect(18, 12, 22, 16) }));
    collect(addB(d, 'B', rect(18, 18, 22, 22)));
    for (const m of msgs) expect(m.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
  });

  it('tree, area, window and keep rejections truncate long names', () => {
    const msgs: string[] = [];
    const collect = (r: Res) => {
      expect(r.ok).toBe(false);
      if (!r.ok) msgs.push(r.message);
    };
    let d = addS_ok(baseDesign(), { name: long, type: 'house', polygon: rect(10, 10, 20, 20) });
    collect(addTree(d, { name: 'T', position: [15, 15], height: 6, spread: 4, kind: 'palm' }, nid()) as Res);
    d = mustOk(addTree(d, { name: long, position: [30, 5], height: 6, spread: 4, kind: 'palm' }, nid()) as Res);
    collect(addTree(d, { name: long, position: [32, 5], height: 6, spread: 4, kind: 'palm' }, nid()) as Res);
    d = mustOk(addArea(d, { name: long.slice(0, 50), x: 0, y: 0, width: 5, depth: 5 }, nid()) as Res);
    collect(addArea(d, { name: long.slice(0, 50), x: 6, y: 6, width: 5, depth: 5 }, nid()) as Res);
    const houseId = findS(d, long).id;
    d = mustOk(addWindow(d, { name: long, structureId: houseId, position: [10, 14], facing: 'north' }, nid()) as Res);
    collect(addWindow(d, { name: long, structureId: houseId, position: [10, 15], facing: 'north' }, nid()) as Res);
    d = mustOk(setKeep(d, d.trees![0]!.id, true) as Res);
    collect(removeItem(d, d.trees![0]!.id) as Res);
    d = mustOk(setKeep(d, houseId, true) as Res);
    collect(removeItem(d, houseId) as Res);
    collect(setLouvres(d, houseId, 'closed') as Res);
    for (const m of msgs) expect(m.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
  });
});
