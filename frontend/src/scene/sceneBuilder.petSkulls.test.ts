// A pet-toxic plant gets a skull entry (drawn as an icon in the 3D label layer) only when Pets is on.
import { describe, expect, it } from 'vitest';
import type { CheckResult, Design, Warning } from '../api/types';
import { buildScene } from './sceneBuilder';

function design(over: Partial<Design> = {}): Design {
  return {
    id: 'd1',
    name: 'D',
    postcode: '2000',
    northAngle: 0,
    lotBoundary: [[0, 0], [10, 0], [10, 20], [0, 20]],
    structures: [],
    beds: [{ id: 'b1', name: 'B', polygon: [[1, 1], [9, 1], [9, 9], [1, 9]], surface: 'mulch' }],
    plantPlacements: [
      { id: 'toxic', plantId: 'p1', bedId: 'b1', position: [3, 3], spread: 1 },
      { id: 'safe', plantId: 'p2', bedId: 'b1', position: [6, 6], spread: 1 },
    ],
    ...over,
  };
}

const warning = (placementId: string, kind: Warning['kind']): Warning => ({
  plantId: 'p1',
  kind,
  message: `${kind} msg`,
  placementId,
  bedId: 'b1',
});

const check = (warnings: Warning[]): CheckResult =>
  ({ beds: [], warnings, unknownPlantIds: [], plants: {} }) as unknown as CheckResult;

const toxicOnly = check([warning('toxic', 'pet_toxic')]);
const build = (d: Design, c: CheckResult | null) => buildScene(d, c, 'summer', {});

describe('scene skulls', () => {
  it('with Pets on, makes a skull for the toxic plant and none for the other plant', () => {
    const scene = build(design({ hasPets: true }), toxicOnly);
    expect((scene.skulls ?? []).map((s) => s.id)).toEqual(['skull:toxic']);
  });

  it('puts the skull above the plant, over the same x and z', () => {
    const scene = build(design({ hasPets: true }), toxicOnly);
    const plant = scene.objects.find((o) => o.id === 'toxic')!;
    const skull = scene.skulls![0]!;
    expect(skull.anchor.x).toBeCloseTo(plant.position.x, 6);
    expect(skull.anchor.z).toBeCloseTo(plant.position.z, 6);
    expect(skull.anchor.y).toBeGreaterThan(plant.position.y + (plant.dimensions.height ?? 0));
  });

  it('with Pets off, makes no skull even when a pet_toxic warning exists', () => {
    expect(build(design({ hasPets: false }), toxicOnly).skulls ?? []).toEqual([]);
    expect(build(design(), toxicOnly).skulls ?? []).toEqual([]);
  });

  it('makes no skull for other warnings, or when there is no check result', () => {
    const other = check([warning('toxic', 'pet_unlisted'), warning('safe', 'scorch')]);
    expect(build(design({ hasPets: true }), other).skulls ?? []).toEqual([]);
    expect(build(design({ hasPets: true }), null).skulls ?? []).toEqual([]);
  });

  it('carries only plain data and is the same on every build', () => {
    const scene = build(design({ hasPets: true }), toxicOnly);
    expect(JSON.parse(JSON.stringify(scene.skulls))).toEqual(scene.skulls);
    expect(build(design({ hasPets: true }), toxicOnly).skulls).toEqual(scene.skulls);
  });

  it('keeps the skull effect object and the bed, structure and area labels as before', () => {
    const scene = build(design({ hasPets: true }), toxicOnly);
    expect(scene.objects.filter((o) => o.kind === 'effect').map((o) => o.shape)).toEqual(['skull']);
    expect((scene.labels ?? []).map((l) => l.id)).toEqual(['bed:b1']);
  });
});
