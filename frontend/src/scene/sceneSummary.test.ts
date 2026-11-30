import { describe, expect, it } from 'vitest';
import type { CheckResult, Design } from '../api/types';
import { buildScene } from './sceneBuilder';
import { hoverLabelFor, sceneSummaryFor } from './sceneSummary';
import type { ColourMap } from './sceneTypes';

const colours: ColourMap = {};

const design: Design = {
  id: 'd1',
  name: 'Corner Yard',
  postcode: '2000',
  northAngle: 0,
  lotBoundary: [[0, 0], [10, 0], [10, 20], [0, 20]],
  structures: [
    { id: 'house1', name: 'Main House', type: 'house', polygon: [[0, 14], [10, 14], [10, 20], [0, 20]], height: 5, keep: true },
    { id: 'roof1', name: 'Pergola', type: 'louvred_roof', polygon: [[1, 8], [4, 8], [4, 11], [1, 11]], louvreState: 'closed' },
    { id: 'roof2', name: 'Side Roof', type: 'louvred_roof', polygon: [[6, 8], [9, 8], [9, 11], [6, 11]] },
  ],
  beds: [{ id: 'bed1', name: 'Herb Bed', polygon: [[1, 1], [4, 1], [4, 4], [1, 4]], surface: 'mulch', keep: true }],
  plantPlacements: [{ id: 'pp1', plantId: 'basil', bedId: 'bed1', position: [2, 2], spread: 0.4 }],
  trees: [
    { id: 't1', name: 'Old Fig', position: [7, 3], height: 8, spread: 5, kind: 'broadleaf', castsShade: true, keep: true },
    { id: 't2', name: 'Date Palm', position: [8, 6], height: 6, spread: 3, kind: 'palm', castsShade: true },
  ],
  windows: [{ id: 'w1', name: 'Bedroom Window', structureId: 'house1', position: [5, 14], facing: 'north_east' }],
};

const check = {
  beds: [],
  warnings: [
    { plantId: 'basil', kind: 'scorch', message: 'Basil may scorch in summer', placementId: 'pp1', bedId: 'bed1' },
    { plantId: 'basil', kind: 'pet_unlisted', message: 'Basil is not on the pet list', detail: 'Check with your vet', placementId: 'pp1', bedId: 'bed1' },
  ],
  unknownPlantIds: [],
  plants: { basil: { commonName: 'Basil', botanicalName: 'Ocimum basilicum', form: 'herb', matureHeight: 0.6 } },
  sceneSun: { summer: { altitudeDeg: 70, pageAngleDeg: 10, sunUp: true }, winter: { altitudeDeg: 30, pageAngleDeg: 10, sunUp: true } },
  windowViews: { w1: 45 },
} as unknown as CheckResult;

describe('sceneSummaryFor', () => {
  const text = sceneSummaryFor(design, check, 'summer');

  it('states name, season and counts', () => {
    expect(text).toContain('Corner Yard');
    expect(text).toContain('summer');
    expect(text).toContain('1 bed');
    expect(text).toContain('3 structures');
    expect(text).toContain('1 plant');
    expect(text).toContain('2 trees');
    expect(text).toContain('1 window');
    expect(text).toContain('2 warnings');
  });

  it('lists every warning message', () => {
    expect(text).toContain('Basil may scorch in summer');
    expect(text).toContain('Basil is not on the pet list');
  });

  it('lists trees with kind, windows with facing, louvred roofs with state', () => {
    expect(text).toContain('Old Fig (broadleaf)');
    expect(text).toContain('Date Palm (palm)');
    expect(text).toContain('Bedroom Window (facing north east)');
    expect(text).toContain('Pergola (closed)');
    expect(text).toContain('Side Roof (open)');
  });

  it('names every kept item', () => {
    expect(text).toContain('Kept items: ');
    for (const n of ['Main House', 'Herb Bed', 'Old Fig']) expect(text).toContain(n);
  });

  it('says the sun is unavailable only when there is no sceneSun', () => {
    expect(text).not.toContain('Sun position is unavailable');
    expect(sceneSummaryFor(design, null, 'winter')).toContain('Sun position is unavailable');
    const noSun = { ...check, sceneSun: undefined } as CheckResult;
    expect(sceneSummaryFor(design, noSun, 'winter')).toContain('Sun position is unavailable');
  });

  it('handles an empty design', () => {
    const empty: Design = { ...design, structures: [], beds: [], plantPlacements: [], trees: undefined, windows: undefined };
    const t = sceneSummaryFor(empty, null, 'summer');
    expect(t).toContain('0 beds');
    expect(t).toContain('0 warnings');
  });
});

describe('hoverLabelFor', () => {
  const scene = buildScene(design, check, 'summer', colours);
  const get = (id: string) => scene.objects.find((o) => o.id === id)!;

  it('structure: name, type, height and keep', () => {
    const label = hoverLabelFor(get('house1'));
    expect(label).toContain('Main House');
    expect(label).toContain('house');
    expect(label).toContain('5 m');
    expect(label).toContain('keep');
  });

  it('bed: name and keep', () => {
    const label = hoverLabelFor(get('bed1'));
    expect(label).toContain('Herb Bed');
    expect(label).toContain('keep');
  });

  it('tree: kind, height and spread', () => {
    const label = hoverLabelFor(get('t1'));
    expect(label).toContain('Old Fig');
    expect(label).toContain('broadleaf');
    expect(label).toContain('8 m');
    expect(label).toContain('5 m');
    expect(hoverLabelFor(get('t2'))).not.toContain('keep');
  });

  it('window: facing in plain words', () => {
    const label = hoverLabelFor(get('w1'));
    expect(label).toContain('Bedroom Window');
    expect(label).toContain('facing north east');
  });

  it('plant: warning messages and pet_unlisted detail', () => {
    const label = hoverLabelFor(get('pp1'));
    expect(label).toContain('Basil');
    expect(label).toContain('Basil may scorch in summer');
    expect(label).toContain('Basil is not on the pet list');
    expect(label).toContain('Check with your vet');
  });
});
