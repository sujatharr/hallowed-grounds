import { describe, expect, it } from 'vitest';
import type { Bed, CheckResult, Design, Structure } from '../api/types';
import { buildScene } from './sceneBuilder';
import { SURFACE_LIFTS } from './surfaceLifts';
import type { ColourMap } from './sceneTypes';

const colours: ColourMap = {
  'color-bg': 'c-bg',
  'color-lawn': 'c-lawn',
  'surface-mulch': 'c-mulch',
  'surface-gravel': 'c-gravel',
  'color-structure-house': 'c-house',
  'color-structure-garage': 'c-garage',
  'color-structure-lawn': 'c-slawn',
  'color-structure-patio': 'c-patio',
  'color-structure-path': 'c-path',
  'color-structure-deck': 'c-deck',
  'color-structure-louvred-roof': 'c-louvre',
  'color-structure-fallback': 'c-fallback',
  'color-pool-water': 'c-water',
  'color-pool-railing': 'c-rail',
  'color-enclosure-mesh': 'c-mesh',
  'color-edging-brick': 'c-brick',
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

const sq: Structure['polygon'] = [[1, 1], [3, 1], [3, 3], [1, 3]];
function st(id: string, type: Structure['type'], extra: Partial<Structure> = {}): Structure {
  return { id, name: id, type, polygon: sq, ...extra };
}
function check(over: Partial<CheckResult> = {}): CheckResult {
  return { beds: [], warnings: [], unknownPlantIds: [], plants: {}, ...over } as unknown as CheckResult;
}
const objs = (d: Design, c: CheckResult | null = null, kind?: string) =>
  buildScene(d, c, 'summer', colours).objects.filter((o) => !kind || o.kind === kind);

describe('buildScene ground, beds and structures', () => {
  it('empty design has only the ground', () => {
    const o = objs(design());
    expect(o.map((x) => x.kind)).toEqual(['ground']);
    expect(o[0].position.y).toBe(SURFACE_LIFTS.ground);
  });

  it('ground is plain with a lawn, grass without', () => {
    expect(objs(design(), null, 'ground')[0].material).toBe('grass');
    const withLawn = objs(design({ structures: [st('l', 'lawn')] }), null, 'ground')[0];
    expect(withLawn.material).toBe('none');
    expect(withLawn.colour).toBe('c-bg');
  });

  it('one bed object per bed, edging carried, zeroArea under 3 points', () => {
    const beds: Bed[] = [
      { id: 'b1', name: 'B1', polygon: sq, surface: 'mulch', edging: 'brick' },
      { id: 'b2', name: 'B2', polygon: [[1, 1], [2, 2]], surface: 'gravel' },
    ];
    const o = objs(design({ beds }), null, 'bed');
    expect(o).toHaveLength(2);
    expect(o[0].edging).toEqual({ colour: 'c-brick', riseM: 0.05 });
    expect(o[0].dimensions.height).toBe(0.2);
    expect(o[0].zeroArea).toBeFalsy();
    expect(o[1].zeroArea).toBe(true);
    expect(o[1].edging).toBeUndefined();
  });

  it('heights come from structureHeights first, then resolveHeight', () => {
    const d = design({ structures: [st('h', 'house'), st('g', 'garage'), st('s', 'shed', { height: 4 })] });
    const o = objs(d, check({ structureHeights: { h: 7 } }), 'structure');
    expect(o.map((x) => x.dimensions.height)).toEqual([7, 3, 4]);
    expect(o[0].colour).toBe('c-house');
    expect(o[1].colour).toBe('c-garage');
    expect(o[0].material).toBe('roofHatch');
  });

  it('louvred roof closed is solid and casts a shadow; open or absent is not', () => {
    const d = design({
      structures: [
        st('c', 'louvred_roof', { louvreState: 'closed' }),
        st('o', 'louvred_roof', { louvreState: 'open' }),
        st('a', 'louvred_roof'),
      ],
    });
    const o = objs(d, null, 'structure');
    expect(o.map((x) => x.shape)).toEqual(['roof_slab', 'roof_slab', 'roof_slab']);
    expect(o.map((x) => x.solid)).toEqual([true, false, false]);
    expect(o.map((x) => x.castsShadow)).toEqual([true, false, false]);
  });

  it('applies surface lifts to lawn, pool and flat patio/path', () => {
    const d = design({
      structures: [st('l', 'lawn'), st('p', 'pool'), st('t', 'patio'), st('w', 'path', { height: 0.1 })],
    });
    const o = objs(d, null, 'structure');
    expect(o[0].position.y).toBe(SURFACE_LIFTS.lawn);
    expect(o[0].shape).toBe('polygon_flat');
    expect(o[1].position.y).toBe(SURFACE_LIFTS.poolWater);
    expect(o[1].opacity).toBeGreaterThan(0);
    expect(o[1].opacity).toBeLessThan(1);
    expect(o[2].position.y).toBe(SURFACE_LIFTS.flatPatioOrPath);
    expect(o[2].shape).toBe('polygon_flat');
    expect(o[3].shape).toBe('polygon_extrusion');
    expect(SURFACE_LIFTS.lawn).toBeLessThan(SURFACE_LIFTS.poolWater);
    expect(SURFACE_LIFTS.poolWater).toBeLessThan(SURFACE_LIFTS.flatPatioOrPath);
  });

  it('shapes and flags for enclosures, fence and gazebo', () => {
    const d = design({
      structures: [
        st('n', 'netted_enclosure'),
        st('gh', 'glasshouse'),
        st('f', 'pool_fence', { gate: [2, 1] }),
        st('z', 'gazebo'),
        st('dk', 'deck'),
      ],
    });
    const o = objs(d, null, 'structure');
    expect(o[0].wireframe).toBe(true);
    expect(o[1].opacity).toBeGreaterThan(0);
    expect(o[1].opacity).toBeLessThan(1);
    expect(o[2].shape).toBe('railing');
    expect(o[2].gate).toEqual({ x: 2 - 5, z: -(1 - 10) });
    expect(o[3].shape).toBe('roof_slab');
    expect(o[4].material).toBe('timber');
  });

  it('ignores areas and does not mutate inputs', () => {
    const d = design({
      structures: [st('h', 'house')],
      areas: [{ id: 'a', name: 'A', x: 0, y: 0, width: 1, depth: 1 }],
    });
    const c = check({ structureHeights: { h: 6 } });
    const dBefore = JSON.stringify(d);
    const cBefore = JSON.stringify(c);
    const spec = buildScene(d, c, 'winter', colours);
    expect(spec.objects.map((x) => x.kind)).toEqual(['ground', 'structure']);
    expect(JSON.stringify(d)).toBe(dBefore);
    expect(JSON.stringify(c)).toBe(cBefore);
  });
});
