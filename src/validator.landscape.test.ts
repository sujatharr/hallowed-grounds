// Task 6.1 (landscape-elements): validator tests for the new fields and tools.
// Written before the implementation (task 6.2). Until 6.2 adds the new exports to
// validator.ts, `npm run typecheck:test` fails on the missing imports. That is expected.
import { describe, expect, it } from 'vitest';
import {
  validateAddArea,
  validateAddStructure,
  validateAddTree,
  validateAddWindow,
  validateSetBedEdging,
  validateSetLouvres,
} from './validator.js';

const DESIGN_ID = '123e4567-e89b-42d3-a456-426614174000';
const SQUARE = [
  [0, 0],
  [1, 0],
  [1, 1],
];

const structArgs = (over: Record<string, unknown>) => ({
  design_id: DESIGN_ID,
  name: 'Thing',
  type: 'shed',
  polygon: SQUARE,
  ...over,
});

const treeArgs = (over: Record<string, unknown>) => ({
  design_id: DESIGN_ID,
  name: 'Tree',
  position: [3, 4],
  height: 5,
  spread: 3,
  kind: 'broadleaf',
  ...over,
});

const areaArgs = (over: Record<string, unknown>) => ({
  design_id: DESIGN_ID,
  name: 'Front yard',
  x: 0,
  y: 0,
  width: 4,
  depth: 3,
  ...over,
});

const windowArgs = (over: Record<string, unknown>) => ({
  design_id: DESIGN_ID,
  name: 'Bedroom window',
  structure_id: 'house-1',
  position: [2, 0],
  facing: 'north',
  ...over,
});

function expectFail(r: { ok: boolean; error?: { field: string; message: string } }, field: string) {
  expect(r.ok).toBe(false);
  expect(r.error?.field).toBe(field);
  return r.error?.message ?? '';
}

describe('validateAddStructure material (Req 1.7, 5.3)', () => {
  it.each(['pavers', 'gravel', 'stepping_stones', 'concrete'])('accepts %s on a path', (m) => {
    const r = validateAddStructure(structArgs({ type: 'path', material: m }));
    expect(r.ok).toBe(true);
    if (r.ok) expect((r.value as { material?: string }).material).toBe(m);
  });

  it('accepts a path with no material', () => {
    expect(validateAddStructure(structArgs({ type: 'path' })).ok).toBe(true);
  });

  it('rejects an unknown material and lists the four accepted values', () => {
    const msg = expectFail(
      validateAddStructure(structArgs({ type: 'path', material: 'tarmac' })),
      'material',
    );
    for (const v of ['pavers', 'gravel', 'stepping_stones', 'concrete']) {
      expect(msg).toContain(v);
    }
  });

  it('rejects a non-string material on a path', () => {
    expectFail(validateAddStructure(structArgs({ type: 'path', material: 3 })), 'material');
  });

  it.each(['shed', 'pool_fence', 'lawn', 'patio'])(
    'rejects material on %s and says only path takes it',
    (type) => {
      const msg = expectFail(
        validateAddStructure(structArgs({ type, material: 'pavers' })),
        'material',
      );
      expect(msg).toContain('path');
      expect(msg).toContain('only');
    },
  );
});

describe('validateAddStructure gate (Req 1.8)', () => {
  it('accepts a gate point on a pool_fence', () => {
    const r = validateAddStructure(structArgs({ type: 'pool_fence', gate: [0.5, 0] }));
    expect(r.ok).toBe(true);
    if (r.ok) expect((r.value as { gate?: unknown }).gate).toEqual([0.5, 0]);
  });

  it.each(['shed', 'path', 'pool', 'lawn'])(
    'rejects gate on %s and says only pool_fence takes it',
    (type) => {
      const msg = expectFail(validateAddStructure(structArgs({ type, gate: [0, 0] })), 'gate');
      expect(msg).toContain('pool_fence');
      expect(msg).toContain('only');
    },
  );

  it.each([[[1]], [[1, 2, 3]], [['a', 'b']], ['x'], [[Number.NaN, 0]]])(
    'rejects malformed gate %j on a pool_fence',
    (gate) => {
      expectFail(validateAddStructure(structArgs({ type: 'pool_fence', gate })), 'gate');
    },
  );
});

describe('validateAddStructure keep', () => {
  it('accepts a boolean keep', () => {
    expect(validateAddStructure(structArgs({ keep: true })).ok).toBe(true);
    expect(validateAddStructure(structArgs({ keep: false })).ok).toBe(true);
  });
  it('rejects a non-boolean keep', () => {
    expectFail(validateAddStructure(structArgs({ keep: 'yes' })), 'keep');
  });
});

describe('validateAddStructure accepts the new types', () => {
  it.each(['pool', 'pool_fence', 'garage', 'deck', 'gazebo', 'louvred_roof', 'lawn'])(
    '%s',
    (type) => {
      expect(validateAddStructure(structArgs({ type })).ok).toBe(true);
    },
  );
});

describe('validateSetLouvres state (Req 4.6)', () => {
  const args = (over: Record<string, unknown>) => ({
    design_id: DESIGN_ID,
    structure_id: 'roof-1',
    state: 'open',
    ...over,
  });

  it.each(['open', 'closed'])('accepts %s', (state) => {
    const r = validateSetLouvres(args({ state }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toEqual({ designId: DESIGN_ID, structureId: 'roof-1', state });
    }
  });

  it.each(['ajar', 'OPEN', '', 1, null])('rejects state %j, naming state and both values', (state) => {
    const msg = expectFail(validateSetLouvres(args({ state })), 'state');
    expect(msg).toContain('open');
    expect(msg).toContain('closed');
  });

  it('rejects a missing state', () => {
    expectFail(validateSetLouvres({ design_id: DESIGN_ID, structure_id: 'roof-1' }), 'state');
  });
});

describe('validateSetBedEdging edging (Req 7.3)', () => {
  const args = (over: Record<string, unknown>) => ({
    design_id: DESIGN_ID,
    bed_id: 'bed-1',
    edging: 'steel',
    ...over,
  });

  it.each(['none', 'steel', 'brick', 'timber', 'stone'])('accepts %s', (edging) => {
    const r = validateSetBedEdging(args({ edging }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).toEqual({ designId: DESIGN_ID, bedId: 'bed-1', edging });
  });

  it.each(['plastic', 'Steel', '', 7])('rejects edging %j, naming edging and all five values', (edging) => {
    const msg = expectFail(validateSetBedEdging(args({ edging })), 'edging');
    for (const v of ['none', 'steel', 'brick', 'timber', 'stone']) expect(msg).toContain(v);
  });
});

describe('validateAddTree kind (Req 8.3)', () => {
  it.each(['palm', 'broadleaf', 'conifer'])('accepts %s', (kind) => {
    expect(validateAddTree(treeArgs({ kind })).ok).toBe(true);
  });

  it.each(['oak', 'Palm', '', 4, undefined])('rejects kind %j, naming kind and all three values', (kind) => {
    const msg = expectFail(validateAddTree(treeArgs({ kind })), 'kind');
    for (const v of ['palm', 'broadleaf', 'conifer']) expect(msg).toContain(v);
  });
});

describe('validateAddTree height 0.5 to 40 (Req 8.4)', () => {
  it.each([0.5, 0.51, 5, 39.99, 40])('accepts %s', (height) => {
    expect(validateAddTree(treeArgs({ height })).ok).toBe(true);
  });

  it.each([0.49, 0, -1, 40.01, 41, Number.NaN, Number.POSITIVE_INFINITY, '5', undefined])(
    'rejects %j, naming height and the range',
    (height) => {
      const msg = expectFail(validateAddTree(treeArgs({ height })), 'height');
      expect(msg).toContain('0.5');
      expect(msg).toContain('40');
    },
  );
});

describe('validateAddTree spread 0.5 to 30 (Req 8.5)', () => {
  it.each([0.5, 0.51, 3, 29.99, 30])('accepts %s', (spread) => {
    expect(validateAddTree(treeArgs({ spread })).ok).toBe(true);
  });

  it.each([0.49, 0, -2, 30.01, 31, Number.NaN, Number.NEGATIVE_INFINITY, '3', undefined])(
    'rejects %j, naming spread and the range',
    (spread) => {
      const msg = expectFail(validateAddTree(treeArgs({ spread })), 'spread');
      expect(msg).toContain('0.5');
      expect(msg).toContain('30');
    },
  );
});

describe('validateAddTree position (Req 8.6)', () => {
  it('accepts a pair of finite numbers and returns it', () => {
    const r = validateAddTree(treeArgs({ position: [-1.5, 2] }));
    expect(r.ok).toBe(true);
    if (r.ok) expect((r.value as { position: unknown }).position).toEqual([-1.5, 2]);
  });

  it.each([[[1]], [[1, 2, 3]], [['1', '2']], [[Number.NaN, 1]], [[1, Number.POSITIVE_INFINITY]], ['3,4'], [undefined]])(
    'rejects position %j',
    (position) => {
      expectFail(validateAddTree(treeArgs({ position })), 'position');
    },
  );
});

describe('validateAddTree keep and success value', () => {
  it('rejects a non-boolean keep', () => {
    expectFail(validateAddTree(treeArgs({ keep: 1 })), 'keep');
  });

  it('returns camelCase fields', () => {
    const r = validateAddTree(treeArgs({ keep: true }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toMatchObject({
        designId: DESIGN_ID,
        name: 'Tree',
        position: [3, 4],
        height: 5,
        spread: 3,
        kind: 'broadleaf',
        keep: true,
      });
    }
  });
});

describe('validateAddArea name length 1 to 50 (Req 10.3)', () => {
  it.each([1, 2, 49, 50])('accepts %i characters', (n) => {
    expect(validateAddArea(areaArgs({ name: 'a'.repeat(n) })).ok).toBe(true);
  });

  it.each([0, 51, 100])('rejects %i characters, naming name and the range', (n) => {
    const msg = expectFail(validateAddArea(areaArgs({ name: 'a'.repeat(n) })), 'name');
    expect(msg).toContain('1');
    expect(msg).toContain('50');
  });

  it('rejects a non-string name', () => {
    expectFail(validateAddArea(areaArgs({ name: 5 })), 'name');
  });
});

describe('validateAddArea width and depth greater than 0 (Req 10.4)', () => {
  it.each(['width', 'depth'])('accepts a small positive %s', (field) => {
    expect(validateAddArea(areaArgs({ [field]: 0.001 })).ok).toBe(true);
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, '2', undefined])(
    'rejects width %j',
    (v) => {
      expectFail(validateAddArea(areaArgs({ width: v })), 'width');
    },
  );

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, '2', undefined])(
    'rejects depth %j',
    (v) => {
      expectFail(validateAddArea(areaArgs({ depth: v })), 'depth');
    },
  );

  it.each(['x', 'y'])('rejects a non-finite %s', (field) => {
    expectFail(validateAddArea(areaArgs({ [field]: Number.NaN })), field);
  });

  it('returns camelCase fields on success', () => {
    const r = validateAddArea(areaArgs({}));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toEqual({
        designId: DESIGN_ID,
        name: 'Front yard',
        x: 0,
        y: 0,
        width: 4,
        depth: 3,
      });
    }
  });
});

describe('validateAddWindow facing and position (Req 11.5)', () => {
  const FACINGS = [
    'north',
    'north_east',
    'east',
    'south_east',
    'south',
    'south_west',
    'west',
    'north_west',
  ];

  it.each(FACINGS)('accepts facing %s', (facing) => {
    expect(validateAddWindow(windowArgs({ facing })).ok).toBe(true);
  });

  it.each(['up', 'North', 'northeast', '', 90, undefined])(
    'rejects facing %j, naming facing and listing all eight values',
    (facing) => {
      const msg = expectFail(validateAddWindow(windowArgs({ facing })), 'facing');
      for (const v of FACINGS) expect(msg).toContain(v);
    },
  );

  it.each([[[1]], [['a', 'b']], [[Number.NaN, 0]], [undefined]])('rejects position %j', (position) => {
    expectFail(validateAddWindow(windowArgs({ position })), 'position');
  });

  it('rejects a blank structure_id', () => {
    expectFail(validateAddWindow(windowArgs({ structure_id: '' })), 'structure_id');
  });

  it('returns camelCase fields on success', () => {
    const r = validateAddWindow(windowArgs({}));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value).toEqual({
        designId: DESIGN_ID,
        name: 'Bedroom window',
        structureId: 'house-1',
        position: [2, 0],
        facing: 'north',
      });
    }
  });
});
