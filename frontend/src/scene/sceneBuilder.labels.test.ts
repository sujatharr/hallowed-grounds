// Feature: designer-polish (task 21.3). One label per bed, structure and Area, as plain data.
// **Validates: Requirements 10.1, 10.2, 10.3, 10.14**
import { describe, expect, it } from 'vitest';
import { MY_YARD_LITE, MY_YARD_LITE_CHECK } from './myYardLite.testData';
import { buildScene } from './sceneBuilder';
import type { Design } from '../api/types';

const design: Design = {
  ...MY_YARD_LITE,
  beds: [{ id: 'bed1', name: 'Herb bed', polygon: [[1, 1], [5, 1], [5, 3], [1, 3]], surface: 'mulch' }],
  areas: [
    { id: 'a1', name: 'front_yard', x: 0, y: 0, width: 20, depth: 5 },
    { id: 'a2', name: 'side_south', x: 0, y: 10, width: 6, depth: 20 },
  ],
};

describe('scene labels', () => {
  const scene = buildScene(design, MY_YARD_LITE_CHECK, 'summer', {});
  const labels = scene.labels ?? [];

  it('has one label for each bed, each structure and each Area', () => {
    expect(labels.filter((l) => l.kind === 'bed')).toHaveLength(design.beds.length);
    expect(labels.filter((l) => l.kind === 'structure')).toHaveLength(design.structures.length);
    expect(labels.filter((l) => l.kind === 'area')).toHaveLength((design.areas ?? []).length);
    expect(labels).toHaveLength(design.beds.length + design.structures.length + (design.areas ?? []).length);
  });

  it('uses the item name, and the display name for an Area', () => {
    expect(labels.find((l) => l.id === 'bed:bed1')!.text).toBe('Herb bed');
    expect(labels.find((l) => l.id === 'structure:house')!.text).toBe('House');
    expect(labels.find((l) => l.id === 'area:a1')!.text).toBe('Front yard');
    expect(labels.find((l) => l.id === 'area:a2')!.text).toBe('Side (south)');
  });

  it('puts each label above its object', () => {
    const bed = scene.objects.find((o) => o.id === 'bed1')!;
    const bedLabel = labels.find((l) => l.id === 'bed:bed1')!;
    expect(bedLabel.anchor.y).toBeGreaterThan((bed.position.y ?? 0) + (bed.dimensions.height ?? 0));
    const house = scene.objects.find((o) => o.id === 'house')!;
    const houseLabel = labels.find((l) => l.id === 'structure:house')!;
    expect(houseLabel.anchor.y).toBeGreaterThan((house.dimensions.height ?? 0));
    for (const l of labels) expect(l.anchor.y).toBeGreaterThan(0);
  });

  it('places the anchor over the object, in scene x/z', () => {
    const bed = scene.objects.find((o) => o.id === 'bed1')!;
    const bedLabel = labels.find((l) => l.id === 'bed:bed1')!;
    expect(bedLabel.anchor.x).toBeCloseTo(bed.position.x, 6);
    expect(bedLabel.anchor.z).toBeCloseTo(bed.position.z, 6);
  });

  it('gives each label the footprint used for the fit test', () => {
    for (const l of labels) {
      expect(l.footprint.length).toBeGreaterThanOrEqual(3);
      for (const p of l.footprint) {
        expect(Number.isFinite(p.x)).toBe(true);
        expect(Number.isFinite(p.z)).toBe(true);
      }
    }
  });

  it('carries only plain data', () => {
    expect(JSON.parse(JSON.stringify(labels))).toEqual(labels);
  });

  it('does not change the Scene_Object counts: Areas still make no object', () => {
    expect(scene.objects.filter((o) => o.kind === 'bed')).toHaveLength(1);
    expect(scene.objects.filter((o) => o.kind === 'structure')).toHaveLength(design.structures.length);
    expect(scene.objects.some((o) => o.sourceId === 'a1')).toBe(false);
  });

  it('has no labels for a design with no beds, structures or Areas, and does not throw', () => {
    const empty: Design = { ...design, structures: [], beds: [], areas: [], windows: [] };
    expect(buildScene(empty, null, 'summer', {}).labels).toEqual([]);
  });

  it('is the same on every build', () => {
    expect(buildScene(design, MY_YARD_LITE_CHECK, 'summer', {}).labels).toEqual(labels);
  });
});
