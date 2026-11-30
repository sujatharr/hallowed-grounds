// Feature: designer-polish, Property 28 (example tests): one plant object per placement (task 20.1).
// The shape field, ids, sizes and fills of plants and trees do not change when parts are added.
// **Validates: Requirements 11.8, 11.13, 11.16**
import { describe, expect, it } from 'vitest';
import type { CheckResult, Design, Form, Warning } from '../api/types';
import { buildScene } from './sceneBuilder';

const FORMS: Form[] = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'];
const SHAPE: Record<Form, string> = {
  canopy: 'canopy_on_trunk',
  flowering: 'canopy_on_trunk',
  herb: 'mound',
  strappy: 'blade_fan',
  groundcover: 'disc',
  fern: 'frond_set',
};

const design: Design = {
  id: 'd',
  name: 'D',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: [[0, 0], [20, 0], [20, 20], [0, 20]],
  structures: [],
  beds: [{ id: 'bed', name: 'Bed', polygon: [[1, 1], [19, 1], [19, 9], [1, 9]], surface: 'mulch' }],
  plantPlacements: FORMS.map((f, i) => ({ id: `pl-${f}`, plantId: `plant-${f}`, bedId: 'bed', position: [2 + i * 2.5, 5] as [number, number], spread: 0.8 + i * 0.1 })),
  trees: [
    { id: 't-b', name: 'Fig', position: [3, 15], height: 6, spread: 4, kind: 'broadleaf', castsShade: true },
    { id: 't-p', name: 'Palm', position: [8, 15], height: 4, spread: 2, kind: 'palm', castsShade: true },
    { id: 't-c', name: 'Pine', position: [13, 15], height: 8, spread: 3, kind: 'conifer', castsShade: true },
  ],
};

const warnings: Warning[] = [
  { plantId: 'plant-herb', kind: 'scorch', message: 'scorch', placementId: 'pl-herb', bedId: 'bed' },
  { plantId: 'plant-fern', kind: 'sulk', message: 'sulk', placementId: 'pl-fern', bedId: 'bed' },
];

const check = {
  beds: [],
  warnings,
  unknownPlantIds: [],
  plants: Object.fromEntries(
    FORMS.map((f, i) => [
      `plant-${f}`,
      { commonName: `Common ${f}`, botanicalName: `Bot ${f}`, form: f, matureSpread: 1 + i, matureHeight: 0.5 + i * 0.3 },
    ]),
  ),
  location: { lat: 0, lon: 0, fallback: false },
} as unknown as CheckResult;

const COLOURS = { 'color-plant-flower': '#ff00ff' };

describe('plants and trees keep their one object, shape, size and fill', () => {
  const scene = buildScene(design, check, 'summer', COLOURS);

  it('has exactly one plant object per placement, with the placement id', () => {
    const plants = scene.objects.filter((o) => o.kind === 'plant');
    expect(plants.map((o) => o.id).sort()).toEqual(design.plantPlacements.map((p) => p.id).sort());
  });

  for (const [i, form] of FORMS.entries()) {
    it(`${form}: shape ${SHAPE[form]}, footprint from the placement spread, height from matureHeight`, () => {
      const plant = scene.objects.find((o) => o.kind === 'plant' && o.id === `pl-${form}`)!;
      expect(plant.shape).toBe(SHAPE[form]);
      expect(plant.dimensions.diameter).toBeCloseTo(0.8 + i * 0.1, 9);
      expect(plant.dimensions.height).toBeCloseTo(0.5 + i * 0.3, 9);
    });
  }

  it('keeps the fills: a scorched plant is brown, a sulking one is a ghost, the rest are normal', () => {
    const fill = (id: string) => scene.objects.find((o) => o.kind === 'plant' && o.id === id)!.fill;
    expect(fill('pl-herb')).toBe('brown');
    expect(fill('pl-fern')).toBe('ghost');
    expect(fill('pl-canopy')).toBe('normal');
  });

  it('keeps the tree shapes with their trunks: broadleaf canopy on trunk, palm fronds, conifer cone', () => {
    const shape = (id: string) => scene.objects.find((o) => o.kind === 'tree' && o.id === id)!.shape;
    expect(shape('t-b')).toBe('canopy_on_trunk');
    expect(shape('t-p')).toBe('frond_set');
    expect(shape('t-c')).toBe('cone_layers');
  });

  it('gives a plant with no catalogue entry one object with its own spread and the neutral height', () => {
    const lonely: Design = { ...design, plantPlacements: [{ id: 'x', plantId: 'unknown', bedId: 'bed', position: [3, 3], spread: 1.4 }] };
    const o = buildScene(lonely, check, 'summer', COLOURS).objects.filter((x) => x.kind === 'plant');
    expect(o).toHaveLength(1);
    expect(o[0]!.dimensions.diameter).toBe(1.4);
    expect(o[0]!.dimensions.height).toBe(0.5);
  });
});
