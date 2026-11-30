import { describe, expect, it } from 'vitest';
import type { CheckResult, Design, Structure, Warning } from '../api/types';
import { buildScene } from './sceneBuilder';
import type { ColourMap } from './sceneTypes';

const colours: ColourMap = {
  'color-bg': 'c-bg',
  'color-lawn': 'c-lawn',
  'color-structure-house': 'c-house',
  'color-plant-canopy-canopy': 'c-canopy',
  'color-plant-herb-canopy': 'c-herb',
  'color-plant-wilt-fill': 'c-wilt',
  'color-plant-ghost-fill': 'c-ghost',
  'color-tree-canopy': 'c-tree',
  'color-window-mark': 'c-window',
  'color-skull-fill': 'c-skull',
  'color-effect-glyph': 'c-glyph',
  'color-effect-eyes': 'c-eyes',
};

function design(over: Partial<Design> = {}): Design {
  return {
    id: 'd1',
    name: 'D',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [10, 0], [10, 20], [0, 20]],
    structures: [],
    beds: [],
    plantPlacements: [],
    ...over,
  };
}
function check(over: Partial<CheckResult> = {}): CheckResult {
  return { beds: [], warnings: [], unknownPlantIds: [], plants: {}, ...over } as unknown as CheckResult;
}
const warn = (placementId: string, kind: Warning['kind']): Warning => ({
  plantId: 'p', kind, message: `${kind} msg`, placementId, bedId: 'b1',
});
const place = (id: string, plantId = 'p', spread = 1.5) => ({
  id, plantId, bedId: 'b1', position: [4, 6] as [number, number], spread,
});
const bed = { id: 'b1', name: 'B', polygon: [[1, 1], [9, 1], [9, 9], [1, 9]] as [number, number][], surface: 'mulch' as const };
const build = (d: Design, c: CheckResult | null = null) => buildScene(d, c, 'summer', colours);

describe('buildScene plants', () => {
  it('uses the placement spread, catalogue height and form shape', () => {
    const c = check({ plants: { p: { commonName: 'Fern', botanicalName: 'F. f', form: 'fern', matureSpread: 9, matureHeight: 2.5 } } });
    const s = build(design({ beds: [bed], plantPlacements: [place('pl1')] }), c);
    const p = s.objects.find((o) => o.kind === 'plant')!;
    expect(p.shape).toBe('frond_set');
    expect(p.dimensions.diameter).toBe(1.5);
    expect(p.dimensions.height).toBe(2.5);
    expect(p.position).toMatchObject({ x: -1, z: 4, y: 0.2 });
    expect(p.sourceId).toBe('pl1');
    expect(p.label.name).toBe('Fern');
    expect(p.fill).toBe('normal');
  });

  it('a placement with no catalogue entry still gets a canopy plant with a default height', () => {
    const s = build(design({ plantPlacements: [place('pl1', 'zzz', 2)] }), check());
    const p = s.objects.filter((o) => o.kind === 'plant');
    expect(p).toHaveLength(1);
    expect(p[0].shape).toBe('canopy_on_trunk');
    expect(p[0].dimensions.diameter).toBe(2);
    expect(p[0].dimensions.height).toBeGreaterThan(0);
  });

  it('brown wins over ghost, carries effect set and effect objects', () => {
    const c = check({
      plants: { p: { commonName: 'P', botanicalName: 'P p', form: 'herb', matureHeight: 1 } },
      warnings: [warn('pl1', 'scorch'), warn('pl1', 'sulk'), warn('pl1', 'pet_toxic'), warn('pl1', 'possum'), warn('pl1', 'crowding'), warn('nope', 'pet_toxic')],
    });
    const s = build(design({ beds: [bed], plantPlacements: [place('pl1')] }), c);
    const p = s.objects.find((o) => o.kind === 'plant')!;
    expect(p.fill).toBe('brown');
    expect(p.drooping).toBe(true);
    expect(p.colour).toBe('c-wilt');
    expect([...p.effects].sort()).toEqual(['bang', 'eyes', 'ghost', 'skull', 'wilt']);
    const fx = s.objects.filter((o) => o.kind === 'effect');
    expect(fx.map((e) => e.shape).sort()).toEqual(['bang', 'eyes', 'skull']);
    expect(fx.every((e) => e.sourceId === 'pl1' && e.id.startsWith('pl1:'))).toBe(true);
    expect(fx.find((e) => e.shape === 'skull')!.position.y).toBeGreaterThan(p.position.y + 1);
  });

  it('ghost fill has opacity strictly between 0 and 1; warning with no placement is skipped', () => {
    const c = check({ warnings: [warn('pl1', 'sulk'), warn('ghost-town', 'possum')] });
    const s = build(design({ plantPlacements: [place('pl1')] }), c);
    const p = s.objects.find((o) => o.kind === 'plant')!;
    expect(p.fill).toBe('ghost');
    expect(p.opacity).toBeGreaterThan(0);
    expect(p.opacity).toBeLessThan(1);
    expect(s.objects.filter((o) => o.kind === 'effect')).toHaveLength(0);
  });

  it('carries keep', () => {
    const s = build(design({ plantPlacements: [{ ...place('pl1'), keep: true }] }));
    expect(s.objects.find((o) => o.kind === 'plant')!.keep).toBe(true);
  });
});

describe('buildScene trees', () => {
  it('one tree object per tree, absent array is empty', () => {
    expect(build(design()).objects.filter((o) => o.kind === 'tree')).toHaveLength(0);
    const trees = [
      { id: 't1', name: 'Palm', position: [2, 2] as [number, number], height: 6, spread: 3, kind: 'palm' as const, castsShade: true as const, keep: true },
      { id: 't2', name: 'Pine', position: [5, 5] as [number, number], height: 8, spread: 4, kind: 'conifer' as const, castsShade: true as const },
      { id: 't3', name: 'Oak', position: [7, 7] as [number, number], height: 7, spread: 5, kind: 'broadleaf' as const, castsShade: true as const },
    ];
    const t = build(design({ trees })).objects.filter((o) => o.kind === 'tree');
    expect(t.map((x) => x.shape)).toEqual(['frond_set', 'cone_layers', 'canopy_on_trunk']);
    expect(t[0]).toMatchObject({ sourceId: 't1', keep: true, castsShadow: true, effects: [], colour: 'c-tree' });
    expect(t[0].position.y).toBe(0);
    expect(t[0].dimensions).toMatchObject({ diameter: 3, height: 6 });
  });
});

describe('buildScene windows', () => {
  const house = (height?: number): Structure => ({
    id: 'h', name: 'House', type: 'house', polygon: [[0, 0], [5, 0], [5, 5], [0, 5]], height,
  });
  const win = { id: 'w1', name: 'Bedroom', structureId: 'h', position: [2, 0] as [number, number], facing: 'south' as const };
  const winObj = (d: Design, c: CheckResult | null = null) => build(d, c).objects.find((o) => o.kind === 'window')!;

  it('1.0 x 1.2 panel centred at 1.5 m on a tall wall', () => {
    const w = winObj(design({ structures: [house(5)], windows: [win] }), check({ windowViews: { w1: 180 } }));
    expect(w.shape).toBe('panel');
    expect(w.dimensions.width).toBe(1);
    expect(w.dimensions.height).toBe(1.2);
    expect(w.position.y).toBe(1.5);
    expect(w.unattached).toBeFalsy();
    expect(w.colour).toBe('c-window');
    expect(w.facingPageAngleDeg).toBe(180);
    expect(w.label.name).toBe('Bedroom');
  });

  it('is lowered so its top does not exceed a low house', () => {
    const w = winObj(design({ structures: [house(2)], windows: [win] }));
    expect(w.position.y + (w.dimensions.height as number) / 2).toBeLessThanOrEqual(2 + 1e-9);
    expect(w.position.y - (w.dimensions.height as number) / 2).toBeGreaterThanOrEqual(0);
  });

  it('shrinks the panel for a wall shorter than the panel', () => {
    const w = winObj(design({ structures: [house(0.8)], windows: [win] }));
    expect(w.dimensions.height).toBeCloseTo(0.8);
    expect(w.position.y).toBeCloseTo(0.4);
  });

  it('is flagged unattached with no house but still produced', () => {
    const w = winObj(design({ windows: [win] }));
    expect(w.unattached).toBe(true);
    expect(w.position.y).toBe(1.5);
  });

  it('uses structureHeights for the house', () => {
    const w = winObj(design({ structures: [house(5)], windows: [win] }), check({ structureHeights: { h: 1.5 } }));
    expect(w.position.y).toBeCloseTo(0.9);
  });
});
