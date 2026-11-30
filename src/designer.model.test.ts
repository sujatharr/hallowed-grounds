// Task 4.1 (designer): failing-first tests for the optional `brief` and `draftOf` Design fields.
// Expected to fail until task 4.2 adds them to the schema and types.
// Requirements: 1.1, 1.8, 5.6, 9.1.
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DesignSchema } from './schema.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const rect = (x0: number, y0: number, x1: number, y1: number) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const DESIGN_ID = '11111111-1111-4111-8111-111111111111';
const ORIGINAL_ID = '22222222-2222-4222-8222-222222222222';

const baseDesign = (): Record<string, unknown> => ({
  id: DESIGN_ID,
  name: 'T',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: rect(0, 0, 30, 30),
  structures: [{ id: 'h1', name: 'House', type: 'house', polygon: rect(10, 10, 15, 15) }],
  beds: [{ id: 'b1', name: 'Bed', polygon: rect(1, 1, 3, 3), surface: 'mulch' }],
  plantPlacements: [{ id: 'p1', plantId: 'x', bedId: 'b1', position: [2, 2], spread: 1 }],
  hasPets: false,
});

const validBrief = () => ({
  styles: [{ styleId: 'style_coastal' }, { area: 'front_yard', styleId: 'style_cottage' }],
  uses: ['entertaining', 'kids play'],
  maintenance: 'low',
  fragrance: true,
  wishes: 'A shady reading corner',
  keepNotes: 'Keep the palms',
});

const withBrief = (brief: unknown) => ({ ...baseDesign(), brief });
const accepts = (d: unknown) => DesignSchema.safeParse(d).success;

describe('DesignSchema: optional brief and draftOf', () => {
  it('accepts a design with neither field', () => {
    expect(accepts(baseDesign())).toBe(true);
  });

  it('accepts a design with a full brief', () => {
    expect(accepts(withBrief(validBrief()))).toBe(true);
  });

  it('accepts a brief with only the required maintenance field', () => {
    expect(accepts(withBrief({ maintenance: 'high' }))).toBe(true);
  });

  it('accepts a design with draftOf', () => {
    expect(accepts({ ...baseDesign(), draftOf: ORIGINAL_ID })).toBe(true);
  });

  it('accepts a design with both brief and draftOf', () => {
    expect(accepts({ ...baseDesign(), brief: validBrief(), draftOf: ORIGINAL_ID })).toBe(true);
  });

  it('keeps brief and draftOf in the parsed result', () => {
    const d = { ...baseDesign(), brief: validBrief(), draftOf: ORIGINAL_ID };
    const parsed = DesignSchema.safeParse(d);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data).toHaveProperty('brief', validBrief());
      expect(parsed.data).toHaveProperty('draftOf', ORIGINAL_ID);
    }
  });

  it('does not add brief or draftOf to a design that lacks them', () => {
    const parsed = DesignSchema.parse(baseDesign());
    expect(Object.hasOwn(parsed, 'brief')).toBe(false);
    expect(Object.hasOwn(parsed, 'draftOf')).toBe(false);
  });

  it.each([
    ['a string', 'low'],
    ['a number', 5],
    ['an array', []],
    ['null', null],
  ])('rejects a brief that is %s', (_label, brief) => {
    expect(accepts(withBrief(brief))).toBe(false);
  });

  it('rejects a brief without maintenance', () => {
    const { maintenance: _m, ...rest } = validBrief();
    expect(accepts(withBrief(rest))).toBe(false);
  });

  it.each(['extreme', 'LOW', '', 1, null])('rejects maintenance value %j', (maintenance) => {
    expect(accepts(withBrief({ ...validBrief(), maintenance }))).toBe(false);
  });

  it.each(['low', 'medium', 'high'])('accepts maintenance value %s', (maintenance) => {
    expect(accepts(withBrief({ ...validBrief(), maintenance }))).toBe(true);
  });

  it.each(['wishes', 'keepNotes'])('accepts %s of exactly 500 characters', (field) => {
    expect(accepts(withBrief({ ...validBrief(), [field]: 'a'.repeat(500) }))).toBe(true);
  });

  it.each(['wishes', 'keepNotes'])('rejects %s over 500 characters', (field) => {
    expect(accepts(withBrief({ ...validBrief(), [field]: 'a'.repeat(501) }))).toBe(false);
  });

  it.each([
    ['fragrance', 'yes'],
    ['uses', 'entertaining'],
    ['uses', [1]],
    ['styles', 'style_coastal'],
    ['styles', [{ area: 'front_yard' }]],
    ['wishes', 7],
  ])('rejects a brief with a wrong type for %s', (field, value) => {
    expect(accepts(withBrief({ ...validBrief(), [field]: value }))).toBe(false);
  });

  it('rejects a draftOf that is not a string', () => {
    expect(accepts({ ...baseDesign(), draftOf: 42 })).toBe(false);
  });
});

describe('brief and draftOf round trip through save and load', () => {
  let dir: string;
  let store: DesignStore;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-designer-model-'));
    store = new DesignStore(dir);
    await store.init();
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('returns a design with brief and draftOf unchanged', async () => {
    const design = { ...baseDesign(), brief: validBrief(), draftOf: ORIGINAL_ID } as unknown as Design;
    expect((await store.save(design)).status).toBe('ok');
    const loaded = await store.load(design.id);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') expect(loaded.design).toEqual(design);
  });

  it('returns a design with only a brief unchanged and adds no draftOf', async () => {
    const design = { ...baseDesign(), brief: validBrief() } as unknown as Design;
    expect((await store.save(design)).status).toBe('ok');
    const loaded = await store.load(design.id);
    expect(loaded.status).toBe('ok');
    if (loaded.status === 'ok') {
      expect(loaded.design).toEqual(design);
      expect(loaded.design).not.toHaveProperty('draftOf');
    }
  });
});
