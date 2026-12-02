// Feature: final-touches (task 4). A 3D label is hidden when its anchor is behind a building from the camera.
// **Validates: Requirements 3.1, 3.2, 3.3, 3.5, 7.7, 7.8, 7.17**
import { describe, expect, it } from 'vitest';
import type { Design } from '../api/types';
import { heroView } from './cameraPresets';
import { LabelOcclusionCache, buildOccluders, isAnchorHidden, type Occluder } from './labelOcclusion';
import { buildScene } from './sceneBuilder';

const box = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** A 20 x 20 m lot, north at the top, a 4 m tall house in the middle and two areas beside it. */
const design: Design = {
  id: 'd1',
  name: 'Occlusion yard',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: box(0, 0, 20, 20),
  structures: [
    { id: 'house', name: 'House', type: 'house', polygon: box(6, 8, 14, 12), height: 4 },
    { id: 'shed', name: 'Shed', type: 'shed', polygon: box(16, 2, 18, 4), height: 2 },
  ],
  beds: [],
  plantPlacements: [],
  areas: [
    // Page-bottom is south for north angle 0: this area sits 0.3 m south of the house's south wall.
    { id: 'south', name: 'side_south', x: 6, y: 5, width: 8, depth: 3 },
    // This one sits on the north (camera) side of the house.
    { id: 'north', name: 'side_north', x: 6, y: 12, width: 8, depth: 3 },
  ],
};

const scene = buildScene(design, null, 'summer', {});
const labels = scene.labels ?? [];
const hero = heroView(scene.lotBoundingBox, design.northAngle).position;
const occluders = buildOccluders(scene.objects);

describe('buildOccluders', () => {
  it('takes the house and leaves the shed', () => {
    expect(occluders.map((o) => o.id)).toEqual(['house']);
    expect(occluders[0]!.height).toBeCloseTo(4, 6);
  });

  it('skips a house with no height or fewer than 3 footprint points', () => {
    const house = scene.objects.find((o) => o.id === 'house')!;
    expect(buildOccluders([{ ...house, dimensions: { ...house.dimensions, height: 0 } }])).toEqual([]);
    expect(buildOccluders([{ ...house, footprint: house.footprint!.slice(0, 2) }])).toEqual([]);
  });
});

describe('labels behind the house from the Hero view', () => {
  it('hides the label whose anchor is behind the house', () => {
    const label = labels.find((l) => l.id === 'area:south')!;
    expect(label.text).toBe('Side (south)');
    expect(isAnchorHidden(hero, label.anchor, occluders)).toBe(true);
    const update = new LabelOcclusionCache(labels, occluders).update(hero, 0);
    expect(update.hiddenIds.has('area:south')).toBe(true);
  });

  it('shows a label on the camera side of the house', () => {
    const label = labels.find((l) => l.id === 'area:north')!;
    expect(isAnchorHidden(hero, label.anchor, occluders)).toBe(false);
  });

  it('shows the house label, which floats above the roof, from the Hero view', () => {
    const label = labels.find((l) => l.id === 'structure:house')!;
    expect(isAnchorHidden(hero, label.anchor, occluders)).toBe(false);
  });
});

describe('isAnchorHidden', () => {
  const house: Occluder = {
    id: 'h',
    footprint: [
      { x: -2, z: -2 },
      { x: 2, z: -2 },
      { x: 2, z: 2 },
      { x: -2, z: 2 },
    ],
    height: 4,
  };

  it('does not hide a label seen from high above the house', () => {
    expect(isAnchorHidden({ x: 0, y: 50, z: -30 }, { x: 0, y: 4.4, z: 3.1 }, [house])).toBe(false);
    expect(isAnchorHidden({ x: 0, y: 50, z: 0 }, { x: 0, y: 4.4, z: 0 }, [house])).toBe(false);
  });

  it('hides an anchor inside the building', () => {
    expect(isAnchorHidden({ x: 0, y: 10, z: -20 }, { x: 0, y: 0.4, z: 0 }, [house])).toBe(true);
  });

  it('hides an anchor on the far side of the building from a low camera', () => {
    expect(isAnchorHidden({ x: 0, y: 1.5, z: -10 }, { x: 0, y: 0.4, z: 5 }, [house])).toBe(true);
  });

  it('does not hide an anchor just outside a wall face, seen from outside', () => {
    expect(isAnchorHidden({ x: 0, y: 1.5, z: -10 }, { x: 0, y: 0.4, z: -2.02 }, [house])).toBe(false);
  });

  it('does not hide anything when there are no buildings, or the anchor is not finite', () => {
    expect(isAnchorHidden({ x: 0, y: 1.5, z: -10 }, { x: 0, y: 0.4, z: 5 }, [])).toBe(false);
    expect(isAnchorHidden({ x: 0, y: 1.5, z: -10 }, { x: Number.NaN, y: 0.4, z: 5 }, [house])).toBe(false);
  });
});

describe('LabelOcclusionCache', () => {
  const cacheLabels = labels.map((l) => ({ id: l.id, anchor: l.anchor }));
  const behind = labels.find((l) => l.id === 'area:south')!;

  it('does not recompute when the camera has not moved', () => {
    const cache = new LabelOcclusionCache(cacheLabels, occluders, 100);
    const first = cache.update(hero, 0);
    expect(first.recomputed).toBe(true);
    const again = cache.update({ ...hero }, 16);
    expect(again.recomputed).toBe(false);
    expect(again.stale).toBe(false);
    expect(again.hiddenIds).toBe(first.hiddenIds);
  });

  it('keeps the old answer and reports stale when the camera moves inside the interval', () => {
    const cache = new LabelOcclusionCache(cacheLabels, occluders, 100);
    const first = cache.update(hero, 0);
    const moved = cache.update({ x: hero.x + 1, y: hero.y, z: hero.z }, 50);
    expect(moved.recomputed).toBe(false);
    expect(moved.stale).toBe(true);
    expect(moved.hiddenIds).toBe(first.hiddenIds);
  });

  it('recomputes when the camera moves after the interval, and decides again', () => {
    const cache = new LabelOcclusionCache(cacheLabels, occluders, 100);
    expect(cache.update(hero, 0).hiddenIds.has(behind.id)).toBe(true);
    // From directly above, the label is no longer behind the house.
    const above = cache.update({ x: 0, y: 60, z: 0.01 }, 150);
    expect(above.recomputed).toBe(true);
    expect(above.stale).toBe(false);
    expect(above.hiddenIds.has(behind.id)).toBe(false);
  });

  it('starts fresh for a new instance', () => {
    const a = new LabelOcclusionCache(cacheLabels, occluders, 100);
    a.update(hero, 0);
    const b = new LabelOcclusionCache(cacheLabels, occluders, 100);
    expect(b.update(hero, 0).recomputed).toBe(true);
  });

  it('hides nothing when the scene has no building', () => {
    const cache = new LabelOcclusionCache(cacheLabels, [], 100);
    expect(cache.update(hero, 0).hiddenIds.size).toBe(0);
  });
});
