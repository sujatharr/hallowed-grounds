// Feature: designer-polish, Property 27 (example tests): plant parts stay inside the footprint and height.
// Containment is checked here with its own formulas, in scene x/z space.
// **Validates: Requirements 11.2 to 11.10, 11.15**
import { describe, expect, it } from 'vitest';
import type { SymbolForm } from '../plants/symbolFor';
import { MAX_PLANT_PARTS, hashSeed, plantParts } from './plantParts';
import type { PlantPart } from './plantParts';

const FORMS: SymbolForm[] = ['canopy', 'flowering', 'herb', 'strappy', 'groundcover', 'fern'];
const EPS = 1e-9;

/** True when every part lies inside a footprint of radius spread / 2 and a height of `height`. */
function inside(part: PlantPart, spread: number, height: number): boolean {
  const R = spread / 2;
  switch (part.kind) {
    case 'ellipsoid':
    case 'dot':
      return (
        Math.hypot(part.x, part.z) + part.rx <= R + EPS && part.y - part.ry >= -EPS && part.y + part.ry <= height + EPS
      );
    case 'blade': {
      const lean = (part.tiltDeg * Math.PI) / 180;
      const yaw = (part.yawDeg * Math.PI) / 180;
      const tipX = part.x + Math.cos(yaw) * part.rx * Math.sin(lean);
      const tipZ = part.z + Math.sin(yaw) * part.rx * Math.sin(lean);
      return (
        Math.hypot(part.x, part.z) <= R + EPS && Math.hypot(tipX, tipZ) <= R + EPS && part.y + part.rx * Math.cos(lean) <= height + EPS
      );
    }
    case 'frond': {
      const yaw = (part.yawDeg * Math.PI) / 180;
      const tipX = part.x + Math.cos(yaw) * part.rx;
      const tipZ = part.z + Math.sin(yaw) * part.rx;
      return Math.hypot(part.x, part.z) <= R + EPS && Math.hypot(tipX, tipZ) <= R + EPS && part.y + part.ry <= height + EPS;
    }
    case 'mat':
      return (part.outline ?? []).every((p) => Math.hypot(p.x, p.z) <= R + EPS) && part.y >= -EPS && part.y + part.ry <= height + EPS;
  }
}

const count = (parts: PlantPart[], kind: PlantPart['kind']) => parts.filter((p) => p.kind === kind).length;

describe('plantParts by form', () => {
  const spread = 1.6;
  const height = 1.2;

  it('canopy: 3 to 5 overlapping ellipsoids from the bed surface, no dots, no trunk', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const parts = plantParts('canopy', spread, height, seed);
      expect(count(parts, 'ellipsoid')).toBeGreaterThanOrEqual(3);
      expect(count(parts, 'ellipsoid')).toBeLessThanOrEqual(5);
      expect(parts.every((p) => p.kind === 'ellipsoid')).toBe(true);
      // They start at the bed surface: the lowest point of the cluster is the ground, within a few cm.
      expect(Math.min(...parts.map((p) => p.y - p.ry))).toBeLessThanOrEqual(0.05);
      // They overlap: every ellipsoid touches the first one.
      const first = parts[0]!;
      for (const p of parts) expect(Math.hypot(p.x - first.x, p.z - first.z)).toBeLessThan(p.rx + first.rx);
      // The cluster reaches the plant's height.
      expect(Math.max(...parts.map((p) => p.y + p.ry))).toBeGreaterThan(height * 0.95);
    }
  });

  it('flowering: the canopy cluster plus flower dots', () => {
    const parts = plantParts('flowering', spread, height, 7);
    expect(count(parts, 'ellipsoid')).toBeGreaterThanOrEqual(3);
    expect(count(parts, 'dot')).toBeGreaterThanOrEqual(4);
    expect(parts.length).toBeLessThanOrEqual(MAX_PLANT_PARTS);
  });

  it('herb: a low cluster of small mounds', () => {
    const parts = plantParts('herb', spread, height, 3);
    expect(count(parts, 'ellipsoid')).toBeGreaterThanOrEqual(4);
    expect(count(parts, 'ellipsoid')).toBeLessThanOrEqual(6);
    for (const p of parts) expect(p.y + p.ry).toBeLessThanOrEqual(height * 0.46 + EPS);
  });

  it('strappy: a fan of thin upright blades', () => {
    const parts = plantParts('strappy', spread, height, 5);
    expect(count(parts, 'blade')).toBeGreaterThanOrEqual(7);
    expect(count(parts, 'blade')).toBeLessThanOrEqual(11);
    for (const p of parts) {
      expect(p.tiltDeg).toBeGreaterThanOrEqual(0);
      expect(p.tiltDeg).toBeLessThanOrEqual(25 + EPS);
      expect(p.ry).toBeLessThan(spread * 0.15); // thin
    }
  });

  it('groundcover: one low, irregular mat', () => {
    const parts = plantParts('groundcover', spread, height, 9);
    expect(parts).toHaveLength(1);
    const mat = parts[0]!;
    expect(mat.kind).toBe('mat');
    expect(mat.outline!.length).toBeGreaterThanOrEqual(8);
    expect(mat.ry).toBeLessThanOrEqual(0.15 + EPS);
    const radii = mat.outline!.map((p) => Math.hypot(p.x, p.z));
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(0); // not a perfect circle
  });

  it('fern: arching fronds that reach out and rise', () => {
    const parts = plantParts('fern', spread, height, 11);
    expect(count(parts, 'frond')).toBeGreaterThanOrEqual(6);
    expect(count(parts, 'frond')).toBeLessThanOrEqual(9);
    for (const p of parts) {
      expect(p.rx).toBeGreaterThan(spread * 0.2);
      expect(p.ry).toBeGreaterThan(0);
    }
  });
});

describe('plantParts bounds and determinism', () => {
  it('keeps every part inside the footprint and the height, for every form and many seeds and sizes', () => {
    for (const form of FORMS) {
      for (const [spread, height] of [[0.3, 0.2], [0.8, 1.5], [1.2, 0.4], [3, 4], [0.05, 0.05], [2, 0.1]] as const) {
        for (let seed = 0; seed < 40; seed++) {
          const parts = plantParts(form, spread, height, seed * 2654435761);
          expect(parts.length, `${form} ${spread}x${height}`).toBeGreaterThan(0);
          expect(parts.length).toBeLessThanOrEqual(MAX_PLANT_PARTS);
          for (const p of parts) expect(inside(p, spread, height), `${form} ${p.kind} spread ${spread} height ${height} seed ${seed}`).toBe(true);
        }
      }
    }
  });

  it('is the same for the same inputs and different for different seeds', () => {
    for (const form of FORMS) {
      expect(plantParts(form, 1.5, 1, 42)).toEqual(plantParts(form, 1.5, 1, 42));
    }
    const a = JSON.stringify(plantParts('canopy', 1.5, 1, 1));
    const b = JSON.stringify(plantParts('canopy', 1.5, 1, 2));
    expect(a).not.toBe(b);
  });

  it('hashSeed is a stable number for an id and differs between ids', () => {
    expect(hashSeed('placement-1')).toBe(hashSeed('placement-1'));
    expect(hashSeed('placement-1')).not.toBe(hashSeed('placement-2'));
    expect(Number.isInteger(hashSeed('x'))).toBe(true);
  });

  it('returns no parts for a plant with no size', () => {
    expect(plantParts('canopy', 0, 1, 1)).toEqual([]);
    expect(plantParts('herb', 1, 0, 1)).toEqual([]);
    expect(plantParts('fern', Number.NaN, 1, 1)).toEqual([]);
  });

  it('uses the given spread and not any catalogue value: a bigger spread gives bigger parts', () => {
    const small = plantParts('canopy', 1, 1, 5);
    const big = plantParts('canopy', 2, 1, 5);
    expect(Math.max(...big.map((p) => p.rx))).toBeGreaterThan(Math.max(...small.map((p) => p.rx)));
    for (const p of small) expect(inside(p, 1, 1)).toBe(true);
  });
});
