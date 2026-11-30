/**
 * My yard names (designer-polish task 13): the room is "Bedroom" with "Bedroom west window" and
 * "Bedroom south window". Ids, coordinates and every other field stay as they were.
 *
 * Feature: designer-polish
 * **Validates: Requirements 5.1 to 5.6**
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DesignSchema } from '../schema.js';
import { myYard } from './myYard.js';

const DOCS_JSON = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'my-yard.design.json');

const ROOM_ID = '00000000-0000-4000-8000-000000000003';
const WEST_ID = '00000000-0000-4000-8000-000000000004';
const SOUTH_ID = '00000000-0000-4000-8000-000000000005';

describe('My yard fixture names', () => {
  it('names the room "Bedroom" and keeps its id, type, polygon and height', () => {
    const room = myYard.structures.find((s) => s.id === ROOM_ID)!;
    expect(room.name).toBe('Bedroom');
    expect(room.type).toBe('house');
    expect(room.polygon).toEqual([
      [6.9, 22.9],
      [11.5, 22.9],
      [11.5, 24.3],
      [6.9, 24.3],
    ]);
    expect(room.height).toBe(5);
    expect(room.keep).toBeUndefined();
  });

  it('names its windows "Bedroom west window" and "Bedroom south window" and keeps ids, positions and facings', () => {
    const west = (myYard.windows ?? []).find((w) => w.id === WEST_ID)!;
    const south = (myYard.windows ?? []).find((w) => w.id === SOUTH_ID)!;
    expect(west).toEqual({ id: WEST_ID, name: 'Bedroom west window', structureId: ROOM_ID, position: [9.2, 24.3], facing: 'west' });
    expect(south).toEqual({ id: SOUTH_ID, name: 'Bedroom south window', structureId: ROOM_ID, position: [6.9, 23.6], facing: 'south' });
  });

  it('no longer uses the old names anywhere in the design', () => {
    const text = JSON.stringify(myYard);
    expect(text).not.toContain('New room');
    expect(text).not.toContain('Room west window');
    expect(text).not.toContain('Room south window');
  });

  it('has the same item counts as before (the rename adds and removes nothing)', () => {
    expect(myYard.structures.map((s) => s.name)).toEqual(['House', 'Garage', 'Bedroom', 'Pool', 'Pool fence']);
    expect((myYard.windows ?? []).length).toBe(2);
    expect((myYard.trees ?? []).length).toBe(6);
    expect((myYard.areas ?? []).length).toBe(4);
    expect(myYard.beds.length).toBe(1);
    expect(myYard.plantPlacements.length).toBe(2);
  });
});

describe('docs/my-yard.design.json agrees with the fixture', () => {
  it('holds the same design as the fixture, including the three new names', async () => {
    const json = JSON.parse(await readFile(DOCS_JSON, 'utf8')) as unknown;
    const parsed = DesignSchema.safeParse(json);
    expect(parsed.success).toBe(true);
    // Compare as plain JSON, so key order and undefined fields do not matter.
    expect(json).toEqual(JSON.parse(JSON.stringify(myYard)));
  });
});
