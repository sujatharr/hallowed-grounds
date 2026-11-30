// Feature: designer-polish (task 20.4). Each plant object carries `parts` drawn from the placement's own
// spread and the catalogue's mature height. Trees get none.
// **Validates: Requirements 11.1, 11.9, 11.10, 11.11, 11.13**
import { describe, expect, it } from 'vitest';
import type { CheckResult, Design, Form, Warning } from '../api/types';
import { buildScene } from './sceneBuilder';

const FORMS: Form[] = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'];

function designWith(spread: number, ids: string[] = FORMS.map((f) => `pl-${f}`)): Design {
  return {
    id: 'd',
    name: 'D',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: [[0, 0], [20, 0], [20, 20], [0, 20]],
    structures: [],
    beds: [{ id: 'bed', name: 'Bed', polygon: [[1, 1], [19, 1], [19, 9], [1, 9]], surface: 'mulch' }],
    plantPlacements: FORMS.map((f, i) => ({
      id: ids[i]!,
      plantId: `plant-${f}`,
      bedId: 'bed',
      position: [2 + i * 2.5, 5] as [number, number],
      spread,
    })),
    trees: [{ id: 't', name: 'Fig', position: [3, 15], height: 6, spread: 4, kind: 'broadleaf', castsShade: true }],
  };
}

function checkWith(matureSpread: number, warnings: Warning[] = []): CheckResult {
  return {
    beds: [],
    warnings,
    unknownPlantIds: [],
    plants: Object.fromEntries(
      FORMS.map((f) => [`plant-${f}`, { commonName: f, botanicalName: f, form: f, matureSpread, matureHeight: 1.2 }]),
    ),
    location: { lat: 0, lon: 0, fallback: false },
  } as unknown as CheckResult;
}

const COLOURS = { 'color-plant-flower': '#ff00ff', 'color-plant-flowering-canopy': '#aa00aa' };

describe('plant objects carry parts', () => {
  it('gives each plant parts for its form, and no extra plant object', () => {
    const scene = buildScene(designWith(1.4), checkWith(1.4), 'summer', COLOURS);
    const plants = scene.objects.filter((o) => o.kind === 'plant');
    expect(plants).toHaveLength(FORMS.length);
    const kindsOf = (id: string) => new Set(plants.find((p) => p.id === id)!.parts!.map((x) => x.kind));
    expect(kindsOf('pl-canopy')).toEqual(new Set(['ellipsoid']));
    expect(kindsOf('pl-flowering')).toEqual(new Set(['ellipsoid', 'dot']));
    expect(kindsOf('pl-herb')).toEqual(new Set(['ellipsoid']));
    expect(kindsOf('pl-strappy')).toEqual(new Set(['blade']));
    expect(kindsOf('pl-groundcover')).toEqual(new Set(['mat']));
    expect(kindsOf('pl-fern')).toEqual(new Set(['frond']));
  });

  it('draws the footprint from the placement spread, not the catalogue matureSpread', () => {
    // The placement spread is 0.6; the catalogue says 3. Every part must fit the 0.6 footprint.
    const scene = buildScene(designWith(0.6), checkWith(3), 'summer', COLOURS);
    for (const plant of scene.objects.filter((o) => o.kind === 'plant')) {
      expect(plant.dimensions.diameter).toBe(0.6);
      for (const part of plant.parts!) {
        if (part.kind === 'ellipsoid' || part.kind === 'dot') {
          expect(Math.hypot(part.x, part.z) + part.rx).toBeLessThanOrEqual(0.3 + 1e-9);
        }
        if (part.kind === 'mat') for (const p of part.outline!) expect(Math.hypot(p.x, p.z)).toBeLessThanOrEqual(0.3 + 1e-9);
      }
    }
  });

  it('keeps every part below the mature height', () => {
    const scene = buildScene(designWith(1.4), checkWith(1.4), 'summer', COLOURS);
    for (const plant of scene.objects.filter((o) => o.kind === 'plant')) {
      expect(plant.dimensions.height).toBe(1.2);
      for (const part of plant.parts!) {
        if (part.kind === 'ellipsoid' || part.kind === 'dot') expect(part.y + part.ry).toBeLessThanOrEqual(1.2 + 1e-9);
      }
    }
  });

  it('is the same on every build, and depends on the placement id', () => {
    const a = buildScene(designWith(1.4), checkWith(1.4), 'summer', COLOURS);
    const b = buildScene(designWith(1.4), checkWith(1.4), 'summer', COLOURS);
    expect(a.objects).toEqual(b.objects);
    const renamed = buildScene(designWith(1.4, FORMS.map((f) => `other-${f}`)), checkWith(1.4), 'summer', COLOURS);
    const partsOf = (s: typeof a, id: string) => JSON.stringify(s.objects.find((o) => o.id === id)!.parts);
    expect(partsOf(renamed, 'other-canopy')).not.toBe(partsOf(a, 'pl-canopy'));
  });

  it('colours the flower dots with the flower token in the normal fill, and leaves them to the object colour in a wilt fill', () => {
    const normal = buildScene(designWith(1.4), checkWith(1.4), 'summer', COLOURS);
    const dotsNormal = normal.objects.find((o) => o.id === 'pl-flowering')!.parts!.filter((p) => p.kind === 'dot');
    expect(dotsNormal.length).toBeGreaterThan(0);
    for (const d of dotsNormal) expect(d.colour).toBe('#ff00ff');

    const wilting: Warning = { plantId: 'plant-flowering', kind: 'scorch', message: 's', placementId: 'pl-flowering', bedId: 'bed' };
    const brown = buildScene(designWith(1.4), checkWith(1.4, [wilting]), 'summer', COLOURS);
    const plant = brown.objects.find((o) => o.id === 'pl-flowering')!;
    expect(plant.fill).toBe('brown');
    for (const d of plant.parts!.filter((p) => p.kind === 'dot')) expect(d.colour).toBeUndefined();
  });

  it('keeps the fill, effects, shape and source id on the one object', () => {
    const wilting: Warning = { plantId: 'plant-herb', kind: 'scorch', message: 's', placementId: 'pl-herb', bedId: 'bed' };
    const scene = buildScene(designWith(1.4), checkWith(1.4, [wilting]), 'summer', COLOURS);
    const herb = scene.objects.find((o) => o.id === 'pl-herb')!;
    expect(herb.fill).toBe('brown');
    expect(herb.shape).toBe('mound');
    expect(herb.sourceId).toBe('pl-herb');
    expect(herb.effects).toContain('wilt');
  });

  it('gives trees no parts and keeps their trunk shape', () => {
    const scene = buildScene(designWith(1.4), checkWith(1.4), 'summer', COLOURS);
    const tree = scene.objects.find((o) => o.kind === 'tree')!;
    expect(tree.parts).toBeUndefined();
    expect(tree.shape).toBe('canopy_on_trunk');
  });

  it('gives a plant with no catalogue entry parts from its own spread and the neutral height', () => {
    const lonely: Design = { ...designWith(1.4), plantPlacements: [{ id: 'x', plantId: 'missing', bedId: 'bed', position: [3, 3], spread: 1.4 }] };
    const plant = buildScene(lonely, checkWith(1.4), 'summer', COLOURS).objects.find((o) => o.id === 'x')!;
    expect(plant.parts!.length).toBeGreaterThan(0);
    for (const part of plant.parts!) {
      if (part.kind === 'ellipsoid') expect(part.y + part.ry).toBeLessThanOrEqual(0.5 + 1e-9);
    }
  });
});
