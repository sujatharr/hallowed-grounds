// Feature: designer-polish (task 18). The 3D scene may use scene-* tokens. Without them it uses the
// same colours as before (preservation). With them, they win.
// **Validates: Requirements 7.1, 7.2, 7.11**
import { describe, expect, it } from 'vitest';
import type { Design } from '../api/types';
import { buildScene } from './sceneBuilder';

const design: Design = {
  id: 'd',
  name: 'D',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: [[0, 0], [20, 0], [20, 20], [0, 20]],
  structures: [
    { id: 'house', name: 'House', type: 'house', polygon: [[2, 12], [10, 12], [10, 18], [2, 18]] },
    { id: 'garage', name: 'Garage', type: 'garage', polygon: [[12, 12], [16, 12], [16, 18], [12, 18]] },
    { id: 'pool', name: 'Pool', type: 'pool', polygon: [[2, 2], [8, 2], [8, 6], [2, 6]] },
    { id: 'lawn', name: 'Lawn', type: 'lawn', polygon: [[10, 2], [18, 2], [18, 8], [10, 8]] },
  ],
  beds: [{ id: 'b', name: 'Bed', polygon: [[2, 8], [8, 8], [8, 10], [2, 10]], surface: 'mulch' }],
  plantPlacements: [],
};
const noLawn: Design = { ...design, structures: design.structures.filter((s) => s.type !== 'lawn') };

const OLD = {
  'color-bg': '#000001',
  'color-lawn': '#000002',
  'color-structure-house': '#000003',
  'color-structure-garage': '#000004',
  'color-structure-lawn': '#000005',
  'color-pool-water': '#000006',
  'surface-mulch': '#000007',
};

const colourOf = (d: Design, colours: Record<string, string>, id: string): string =>
  buildScene(d, null, 'summer', colours).objects.find((o) => o.id === id)!.colour;

describe('without scene-* tokens the colours are those of the 2D tokens (preservation)', () => {
  it('ground, structures, pool, lawn and beds use the color-* and surface-* tokens', () => {
    expect(colourOf(noLawn, OLD, 'ground')).toBe('#000002');
    expect(colourOf(design, OLD, 'ground')).toBe('#000001');
    expect(colourOf(design, OLD, 'house')).toBe('#000003');
    expect(colourOf(design, OLD, 'garage')).toBe('#000004');
    expect(colourOf(design, OLD, 'lawn')).toBe('#000005');
    expect(colourOf(design, OLD, 'pool')).toBe('#000006');
    expect(colourOf(design, OLD, 'b')).toBe('#000007');
  });

  it('treats an empty scene-* token (as read from a theme without it) as missing', () => {
    const withEmpty = { ...OLD, 'color-scene-ground': '', 'color-scene-structure-house': '', 'color-scene-surface-mulch': '' };
    expect(colourOf(noLawn, withEmpty, 'ground')).toBe('#000002');
    expect(colourOf(design, withEmpty, 'house')).toBe('#000003');
    expect(colourOf(design, withEmpty, 'b')).toBe('#000007');
  });
});

describe('with scene-* tokens they win', () => {
  const NEW = {
    ...OLD,
    'color-scene-ground': '#00aa01',
    'color-scene-ground-bare': '#00aa02',
    'color-scene-structure-house': '#00aa03',
    'color-scene-structure-garage': '#00aa04',
    'color-scene-lawn': '#00aa05',
    'color-scene-pool-water': '#00aa06',
    'color-scene-surface-mulch': '#00aa07',
  };

  it('uses them for the ground, structures, pool, lawn and beds', () => {
    expect(colourOf(noLawn, NEW, 'ground')).toBe('#00aa01');
    expect(colourOf(design, NEW, 'ground')).toBe('#00aa02');
    expect(colourOf(design, NEW, 'house')).toBe('#00aa03');
    expect(colourOf(design, NEW, 'garage')).toBe('#00aa04');
    expect(colourOf(design, NEW, 'lawn')).toBe('#00aa05');
    expect(colourOf(design, NEW, 'pool')).toBe('#00aa06');
    expect(colourOf(design, NEW, 'b')).toBe('#00aa07');
  });
});
