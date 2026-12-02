// Feature: final-touches (task 5.4). A house and a garage carry a roof colour from the theme; other structures do not.
// **Validates: Requirements 4.1, 5.1, 5.3**
import { describe, expect, it } from 'vitest';
import type { Design } from '../api/types';
import { SCENE_COLOUR_KEYS } from './sceneColours';
import { buildScene } from './sceneBuilder';

const box = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const design: Design = {
  id: 'd1',
  name: 'Roof yard',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: box(0, 0, 30, 30),
  structures: [
    { id: 'house', name: 'House', type: 'house', polygon: box(2, 2, 10, 8), height: 4 },
    { id: 'garage', name: 'Garage', type: 'garage', polygon: box(12, 2, 18, 8), height: 3 },
    { id: 'shed', name: 'Shed', type: 'shed', polygon: box(20, 2, 22, 4), height: 2 },
    { id: 'patio', name: 'Patio', type: 'patio', polygon: box(2, 12, 8, 16) },
  ],
  beds: [],
  plantPlacements: [],
};

const colours = {
  'color-scene-structure-house': '#aaaaaa',
  'color-scene-structure-garage': '#bbbbbb',
  'color-scene-roof-house': '#111111',
  'color-scene-roof-garage': '#222222',
};

describe('roof colour in the scene', () => {
  const scene = buildScene(design, null, 'summer', colours);
  const obj = (id: string) => scene.objects.find((o) => o.id === id)!;

  it('gives a house and a garage their roof colour, and keeps the wall colour', () => {
    expect(obj('house').roofColour).toBe('#111111');
    expect(obj('house').colour).toBe('#aaaaaa');
    expect(obj('garage').roofColour).toBe('#222222');
    expect(obj('garage').colour).toBe('#bbbbbb');
  });

  it('gives a shed and a patio no roof colour', () => {
    expect(obj('shed').roofColour).toBeUndefined();
    expect(obj('patio').roofColour).toBeUndefined();
  });

  it('leaves the roof colour unset when the theme has no roof token', () => {
    const { 'color-scene-roof-house': _h, 'color-scene-roof-garage': _g, ...noRoofs } = colours;
    const bare = buildScene(design, null, 'summer', noRoofs);
    expect(bare.objects.find((o) => o.id === 'house')!.roofColour).toBeUndefined();
    expect(bare.objects.find((o) => o.id === 'garage')!.roofColour).toBeUndefined();
  });

  it('asks the theme for the two roof tokens', () => {
    expect(SCENE_COLOUR_KEYS).toContain('color-scene-roof-house');
    expect(SCENE_COLOUR_KEYS).toContain('color-scene-roof-garage');
  });
});
