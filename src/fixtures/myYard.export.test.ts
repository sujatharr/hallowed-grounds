/**
 * Tests for the "My yard" fixture (src/fixtures/myYard.ts) and its write-if-missing
 * export to docs/my-yard.design.json.
 *
 * The export file is written ONLY if it does not exist yet; if it exists it is never
 * overwritten (same pattern as the golden files). Do not delete it to "refresh" it.
 *
 * Feature: designer, task 20.1 (fails until task 20.2 adds the fixture).
 * **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 8.7, 8.15, 8.16**
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DESIGN_ID_PATTERN } from '../ids.js';
import { DesignSchema } from '../schema.js';
import type { Point } from '../types.js';
import { myYard } from './myYard.js';

const DOCS_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs');
const EXPORT_FILE = path.join(DOCS_DIR, 'my-yard.design.json');

const bbox = (polygon: Point[]) => {
  const xs = polygon.map((p) => p[0]);
  const ys = polygon.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
};

const expectBox = (polygon: Point[], x0: number, x1: number, y0: number, y1: number) => {
  const b = bbox(polygon);
  expect(b.x0).toBeCloseTo(x0, 6);
  expect(b.x1).toBeCloseTo(x1, 6);
  expect(b.y0).toBeCloseTo(y0, 6);
  expect(b.y1).toBeCloseTo(y1, 6);
};

describe('My yard fixture', () => {
  it('has a valid UUID id, the name "My yard", and passes DesignSchema', () => {
    expect(myYard.id).toMatch(DESIGN_ID_PATTERN);
    expect(myYard.name).toBe('My yard');
    expect(DesignSchema.safeParse(myYard).success).toBe(true);
  });

  it('has northAngle 90, a 20 m by 32 m lot and pets off', () => {
    expect(myYard.northAngle).toBe(90);
    expectBox(myYard.lotBoundary, 0, 20, 0, 32);
    expect(myYard.hasPets).toBe(false);
  });

  it('has the house, garage and new room at the specified coordinates', () => {
    const house = myYard.structures.find((s) => s.type === 'house' && s.name !== 'New room');
    expect(house).toBeDefined();
    expectBox(house!.polygon, 6.9, 17, 5.3, 22.9);

    const garage = myYard.structures.find((s) => s.type === 'garage');
    expect(garage).toBeDefined();
    expectBox(garage!.polygon, 0, 6.9, 2.3, 10.6);

    const room = myYard.structures.find((s) => s.type === 'house' && s.name === 'New room');
    expect(room).toBeDefined();
    expectBox(room!.polygon, 6.9, 11.5, 22.9, 24.3);
  });

  it('has windows on the new room facing west and south', () => {
    const room = myYard.structures.find((s) => s.type === 'house' && s.name === 'New room')!;
    const onRoom = (myYard.windows ?? []).filter((w) => w.structureId === room.id);
    expect(onRoom.map((w) => w.facing).sort()).toEqual(['south', 'west']);
  });

  it('has the pool at x 7.3 to 16.8, y 25.4 to 29.4 with a pool fence (y 25.3 to 29.5) around it', () => {
    const pool = myYard.structures.find((s) => s.type === 'pool');
    expect(pool).toBeDefined();
    expectBox(pool!.polygon, 7.3, 16.8, 25.4, 29.4);
    const fence = myYard.structures.find((s) => s.type === 'pool_fence');
    expect(fence).toBeDefined();
    const f = bbox(fence!.polygon);
    expect(f.y0).toBeCloseTo(25.3, 6);
    expect(f.y1).toBeCloseTo(29.5, 6);
    const p = bbox(pool!.polygon);
    expect(f.x0).toBeLessThanOrEqual(p.x0);
    expect(f.x1).toBeGreaterThanOrEqual(p.x1);
    expect(f.y0).toBeLessThanOrEqual(p.y0);
    expect(f.y1).toBeGreaterThanOrEqual(p.y1);
  });

  it('has 6 kept palms along y = 31.5, about 3 m tall with about 2 m spread', () => {
    const palms = (myYard.trees ?? []).filter((t) => t.kind === 'palm');
    expect(palms).toHaveLength(6);
    for (const t of palms) {
      expect(t.keep).toBe(true);
      expect(t.position[1]).toBeCloseTo(31.5, 6);
      expect(t.height).toBeGreaterThanOrEqual(2.5);
      expect(t.height).toBeLessThanOrEqual(3.5);
      expect(t.spread).toBeGreaterThanOrEqual(1.5);
      expect(t.spread).toBeLessThanOrEqual(2.5);
    }
  });

  it('has kept gardenias in the front yard (y 0 to 5.3)', () => {
    const gardenias = myYard.plantPlacements.filter((p) => p.plantId === 'gardenia');
    expect(gardenias.length).toBeGreaterThanOrEqual(1);
    for (const g of gardenias) {
      expect(g.keep).toBe(true);
      expect(g.position[1]).toBeGreaterThanOrEqual(0);
      expect(g.position[1]).toBeLessThanOrEqual(5.3);
    }
  });

  it('has the four named Areas', () => {
    const areas = myYard.areas ?? [];
    expect(areas.map((a) => a.name).sort()).toEqual(
      ['backyard_west', 'front_yard', 'side_north', 'side_south'].sort(),
    );
    const side = areas.find((a) => a.name === 'side_south')!;
    expect([side.x, side.x + side.width, side.y, side.y + side.depth]).toEqual([0, 6.5, 10.6, 32]);
    const back = areas.find((a) => a.name === 'backyard_west')!;
    expect(back.y).toBeCloseTo(29.4, 6);
    expect(back.y + back.depth).toBeCloseTo(32, 6);
    const north = areas.find((a) => a.name === 'side_north')!;
    expect(north.x).toBeCloseTo(17.4, 6);
    expect(north.x + north.width).toBeCloseTo(20, 6);
  });
});

describe('My yard export (write-if-missing)', () => {
  it('writes docs/my-yard.design.json only if missing, never overwrites, and the file parses as My yard', async () => {
    await mkdir(DOCS_DIR, { recursive: true });
    if (!existsSync(EXPORT_FILE)) {
      await writeFile(EXPORT_FILE, `${JSON.stringify(myYard, null, 2)}\n`, { flag: 'wx' });
    }
    expect(existsSync(EXPORT_FILE)).toBe(true);
    const parsed = DesignSchema.safeParse(JSON.parse(await readFile(EXPORT_FILE, 'utf8')));
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data.name).toBe('My yard');
  });
});
