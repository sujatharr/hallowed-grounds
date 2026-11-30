// Task 2.1 (landscape-elements): failing-first tests for the new heights and the schema.
// Requirements: 1.1, 1.2, 1.3, 19.1, 19.3, 20.11.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DesignSchema } from './schema.js';
import { DEFAULT_HEIGHTS, defaultHeightFor, resolveHeight } from './structureHeight.js';

const NEW_HEIGHTS: Record<string, number> = {
  pool: 0, pool_fence: 1.2, garage: 3, deck: 0.3, gazebo: 2.7, louvred_roof: 2.7, lawn: 0,
};
const OLD_HEIGHTS: Record<string, number> = {
  house: 5, shed: 2.5, fence: 1.8, glasshouse: 2.5, shade_house: 2.5,
  netted_enclosure: 2, water_tank: 2, compost_bin: 1, seating: 0.5, patio: 0, path: 0,
};

describe('DEFAULT_HEIGHTS for the new types', () => {
  it.each(Object.entries(NEW_HEIGHTS))('%s defaults to %s', (type, h) => {
    expect(Object.hasOwn(DEFAULT_HEIGHTS, type)).toBe(true);
    expect((DEFAULT_HEIGHTS as Record<string, number>)[type]).toBe(h);
    expect(resolveHeight({ type })).toBe(h);
  });

  it('has exactly eighteen entries', () => {
    expect(Object.keys(DEFAULT_HEIGHTS)).toHaveLength(18);
  });

  it.each(Object.entries(OLD_HEIGHTS))('old entry %s is unchanged at %s', (type, h) => {
    expect((DEFAULT_HEIGHTS as Record<string, number>)[type]).toBe(h);
    expect(defaultHeightFor(type as never)).toBe(h);
  });
});

const rect = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const DESIGN_ID = '11111111-1111-4111-8111-111111111111';

const baseDesign = (): Record<string, unknown> => ({
  id: DESIGN_ID,
  name: 'T',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: rect(0, 0, 30, 30),
  structures: [{ id: 'h1', name: 'House', type: 'house', polygon: rect(10, 10, 15, 15) }],
  beds: [{ id: 'b1', name: 'Bed', polygon: rect(1, 1, 3, 3), surface: 'mulch' }],
  plantPlacements: [{ id: 'p1', plantId: 'x', bedId: 'b1', position: [2, 2], spread: 1 }],
  hasPets: false,
});

const accepts = (d: unknown) => DesignSchema.safeParse(d).success;
const withStructure = (s: Record<string, unknown>) => ({
  ...baseDesign(),
  structures: [{ id: 's9', name: 'S9', polygon: rect(20, 20, 22, 22), ...s }],
});

describe('DesignSchema: new types and optional fields', () => {
  it('accepts the unchanged legacy-shape design', () => {
    expect(accepts(baseDesign())).toBe(true);
  });

  it.each(Object.keys(NEW_HEIGHTS))('accepts structure type %s', (type) => {
    expect(accepts(withStructure({ type }))).toBe(true);
  });

  it('still rejects an unknown structure type', () => {
    expect(accepts(withStructure({ type: 'moat' }))).toBe(false);
  });

  it('accepts and round-trips structure material, gate, louvreState and keep', () => {
    const d = {
      ...baseDesign(),
      structures: [
        { id: 's1', name: 'P', type: 'path', polygon: rect(20, 20, 22, 22), material: 'gravel', keep: true },
        { id: 's2', name: 'F', type: 'pool_fence', polygon: rect(5, 20, 9, 24), gate: [5, 22] },
        { id: 's3', name: 'L', type: 'louvred_roof', polygon: rect(20, 5, 24, 9), louvreState: 'closed' },
      ],
    };
    const parsed = DesignSchema.safeParse(d);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.structures).toEqual(d.structures);
  });

  it('does not invent new keys on a legacy design', () => {
    const parsed = DesignSchema.parse(baseDesign());
    for (const k of ['trees', 'areas', 'windows']) expect(Object.hasOwn(parsed, k)).toBe(false);
    expect(Object.hasOwn(parsed.structures[0], 'louvreState')).toBe(false);
    expect(Object.hasOwn(parsed.beds[0], 'edging')).toBe(false);
  });

  it('accepts and round-trips bed edging and keep, and placement keep', () => {
    const d = baseDesign();
    (d.beds as Record<string, unknown>[])[0] = { ...(d.beds as Record<string, unknown>[])[0], edging: 'brick', keep: true };
    (d.plantPlacements as Record<string, unknown>[])[0] = { ...(d.plantPlacements as Record<string, unknown>[])[0], keep: true };
    const parsed = DesignSchema.safeParse(d);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.beds).toEqual(d.beds);
      expect(parsed.data.plantPlacements).toEqual(d.plantPlacements);
    }
  });

  it('accepts and round-trips trees, areas and windows', () => {
    const d = {
      ...baseDesign(),
      trees: [{ id: 't1', name: 'Fig', position: [4, 4], height: 6, spread: 4, kind: 'broadleaf', castsShade: true, keep: true }],
      areas: [{ id: 'a1', name: 'backyard', x: 0, y: 0, width: 10, depth: 10 }],
      windows: [{ id: 'w1', name: 'Bedroom', structureId: 'h1', position: [10, 12], facing: 'north_east' }],
    };
    const parsed = DesignSchema.safeParse(d);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.trees).toEqual(d.trees);
      expect(parsed.data.areas).toEqual(d.areas);
      expect(parsed.data.windows).toEqual(d.windows);
    }
  });

  it.each([
    ['material not in the list', withStructure({ type: 'path', material: 'marble' })],
    ['material of wrong type', withStructure({ type: 'path', material: 3 })],
    ['louvreState not open/closed', withStructure({ type: 'louvred_roof', louvreState: 'ajar' })],
    ['gate not a point', withStructure({ type: 'pool_fence', gate: [1] })],
    ['keep not boolean', withStructure({ type: 'house', keep: 'yes' })],
  ])('rejects %s', (_label, d) => {
    expect(accepts(d)).toBe(false);
  });

  it('rejects a bed edging outside the list and a non-boolean bed keep', () => {
    const mk = (extra: Record<string, unknown>) => {
      const d = baseDesign();
      (d.beds as Record<string, unknown>[])[0] = { ...(d.beds as Record<string, unknown>[])[0], ...extra };
      return d;
    };
    expect(accepts(mk({ edging: 'plastic' }))).toBe(false);
    expect(accepts(mk({ keep: 1 }))).toBe(false);
  });

  const tree = (o: Record<string, unknown>) => ({
    ...baseDesign(),
    trees: [{ id: 't1', name: 'Fig', position: [4, 4], height: 6, spread: 4, kind: 'palm', castsShade: true, ...o }],
  });

  it.each([
    ['kind', { kind: 'cactus' }],
    ['height below 0.5', { height: 0.4 }],
    ['height above 40', { height: 40.1 }],
    ['spread below 0.5', { spread: 0.4 }],
    ['spread above 30', { spread: 30.1 }],
    ['non-finite height', { height: Number.NaN }],
    ['position not a pair', { position: [1] }],
    ['castsShade not a boolean', { castsShade: 'yes' }],
  ])('rejects a tree with bad %s', (_label, o) => {
    expect(accepts(tree(o))).toBe(false);
  });

  it('accepts tree height and spread at the range limits', () => {
    expect(accepts(tree({ height: 0.5, spread: 0.5 }))).toBe(true);
    expect(accepts(tree({ height: 40, spread: 30 }))).toBe(true);
  });

  const area = (o: Record<string, unknown>) => ({
    ...baseDesign(),
    areas: [{ id: 'a1', name: 'backyard', x: 0, y: 0, width: 10, depth: 10, ...o }],
  });

  it.each([
    ['empty name', { name: '' }],
    ['name over 50 chars', { name: 'x'.repeat(51) }],
    ['zero width', { width: 0 }],
    ['negative depth', { depth: -1 }],
  ])('rejects an area with %s', (_label, o) => {
    expect(accepts(area(o))).toBe(false);
  });

  const win = (o: Record<string, unknown>) => ({
    ...baseDesign(),
    windows: [{ id: 'w1', name: 'W', structureId: 'h1', position: [10, 12], facing: 'north', ...o }],
  });

  it('rejects a window with a bad facing', () => {
    expect(accepts(win({ facing: 'up' }))).toBe(false);
  });

  it('rejects a window whose structureId is missing or is not a house', () => {
    expect(accepts(win({ structureId: 'nope' }))).toBe(false);
    const d = win({ structureId: 's2' }) as Record<string, unknown>;
    d.structures = [
      ...(d.structures as unknown[]),
      { id: 's2', name: 'Shed', type: 'shed', polygon: rect(20, 20, 22, 22) },
    ];
    expect(accepts(d)).toBe(false);
  });

  it('accepts a window on a house', () => {
    expect(accepts(win({}))).toBe(true);
  });

  it('rejects tree, area and window ids that collide with other ids', () => {
    expect(accepts(tree({ id: 'b1' }))).toBe(false);
    expect(accepts(area({ id: 'h1' }))).toBe(false);
    expect(accepts(win({ id: 'p1' }))).toBe(false);
    const d = { ...tree({}), areas: [{ id: 't1', name: 'a', x: 0, y: 0, width: 1, depth: 1 }] };
    expect(accepts(d)).toBe(false);
  });

  // Feature: landscape-elements, Property: any facing from the eight values is accepted
  it('accepts every Facing and every Louvre_State', () => {
    const facings = ['north', 'north_east', 'east', 'south_east', 'south', 'south_west', 'west', 'north_west'];
    fc.assert(
      fc.property(fc.constantFrom(...facings), fc.constantFrom('open', 'closed'), (facing, state) => {
        const d = win({ facing }) as Record<string, unknown>;
        d.structures = [
          ...(d.structures as unknown[]),
          { id: 'lr', name: 'LR', type: 'louvred_roof', polygon: rect(20, 20, 22, 22), louvreState: state },
        ];
        return accepts(d);
      }),
      { numRuns: 20 },
    );
  });
});
