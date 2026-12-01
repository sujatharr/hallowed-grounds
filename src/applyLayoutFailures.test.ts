/**
 * apply_layout failures the model can act on (designer-efficiency task 5).
 * - the structured `failures` list is complete, with item, itemType, kind and message for every problem
 * - plant_sun_mismatch carries the bed's sun hours and plants that fit; does_not_fit carries the fit counts
 * - the human-readable message is unchanged (capped at 200 characters)
 * - a louvred roof inside a patio that was placed at a find_spot candidate is accepted
 *
 * Feature: designer-efficiency
 * **Validates: Requirements 4.1 to 4.11, 4.13, 6.3**
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { applyLayout } from './applyLayout.js';
import type { ApplyLayoutResult, LayoutInput } from './applyLayout.js';
import { findSpot } from './findSpot.js';
import { newDesignId } from './ids.js';
import { MAX_MESSAGE_LENGTH } from './messages.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design, Point } from './types.js';

const DRAFT_ID = '9f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a09';
const ORIGINAL_ID = 'af1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a0a';
const YEAR = new Date().getFullYear();
const catalogue = loadCatalogue();

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

/** A 20 x 20 m draft with a kept house, a shed, a kept bed, an old bed and a kept palm. */
const makeDraft = (): Design =>
  ({
    id: DRAFT_ID,
    name: 'Draft',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: box(0, 0, 20, 20),
    structures: [
      { id: 'st-house', name: 'House', type: 'house', polygon: box(2, 2, 6, 6), height: 4, keep: true },
      { id: 'st-shed', name: 'Shed', type: 'shed', polygon: box(16, 2, 18, 4), height: 2 },
    ],
    beds: [
      { id: 'bd-kept', name: 'Front bed', polygon: box(10, 10, 13, 13), surface: 'mulch', keep: true },
      { id: 'bd-old', name: 'Old bed', polygon: box(1, 14, 4, 17), surface: 'mulch' },
    ],
    plantPlacements: [],
    trees: [{ id: 'tr-kept', name: 'Palm', position: [16, 16], height: 3, spread: 2, kind: 'palm', castsShade: true, keep: true }],
    hasPets: false,
    draftOf: ORIGINAL_ID,
  }) as unknown as Design;

type Failure = {
  item: string;
  itemType: string;
  kind: string;
  code?: string;
  message: string;
  suggestion?: string;
  details?: Record<string, any>;
};
type Rejected = Extract<ApplyLayoutResult, { ok: false }> & { failures?: Failure[] };

function rejected(layout: LayoutInput): Rejected {
  const r = applyLayout(makeDraft(), layout, catalogue, newDesignId, YEAR);
  if (r.ok) throw new Error('expected a rejection');
  return r as Rejected;
}

const SUN_BED = box(8, 15, 12, 19);

/** A catalogue plant that this draft's open bed rejects as a sun mismatch (found by trying them). */
function mismatchPlantId(): string {
  for (const p of catalogue.searchPlants({})) {
    if (p.matureSpread > 1.2) continue;
    const r = applyLayout(
      makeDraft(),
      { beds: [{ name: 'Sun bed', polygon: SUN_BED, plants: [{ plantId: p.id, count: 1 }] }] },
      catalogue,
      newDesignId,
      YEAR,
    );
    if (!r.ok && r.kind === 'plant_sun_mismatch') return p.id;
  }
  throw new Error('no catalogue plant is rejected for sun in the open test bed');
}
const BAD_PLANT = mismatchPlantId();

/** A layout with six independent problems. */
const manyProblems = (): LayoutInput => ({
  remove: ['bd-kept'],
  structures: [
    { name: 'Bad shed', type: 'shed', polygon: box(30, 30, 32, 32) },
    { name: 'Overlapper', type: 'shed', polygon: box(3, 3, 5, 5) },
    { name: 'Shed', type: 'shed', polygon: box(10, 2, 12, 4) },
  ],
  beds: [
    { name: 'Tiny herbs', polygon: box(1, 8, 2, 9), plants: [{ plantId: 'chives', count: 40 }] },
    { name: 'Sun bed', polygon: SUN_BED, plants: [{ plantId: BAD_PLANT, count: 1 }] },
  ],
});

describe('failures list (pure applyLayout)', () => {
  it('lists every problem of a layout with several problems', () => {
    const r = rejected(manyProblems());
    expect(r.kind).toBe('invalid_layout');
    const f = r.failures!;
    expect(f.map((x) => x.item)).toEqual(['Front bed', 'Bad shed', 'Overlapper', 'Shed', 'Tiny herbs', 'Sun bed']);
    expect(f.map((x) => x.kind)).toEqual(['kept_item', 'outside_lot', 'overlap', 'duplicate_name', 'does_not_fit', 'plant_sun_mismatch']);
    expect(f.map((x) => x.itemType)).toEqual(['bed', 'structure', 'structure', 'structure', 'bed', 'bed']);
    for (const x of f) {
      expect(x.message.length).toBeGreaterThan(0);
      expect(typeof x.item).toBe('string');
    }
  });

  it('keeps the human-readable message as before, capped at 200 characters, while failures is not cut', () => {
    const r = rejected(manyProblems());
    expect(r.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
    expect(r.message).toContain('Layout not applied');
    const structures = Array.from({ length: 30 }, (_, i) => ({
      name: `Far away structure number ${i}`,
      type: 'shed' as const,
      polygon: box(100 + i, 100, 101 + i, 101),
    }));
    const many = rejected({ structures });
    expect(many.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
    expect(many.failures).toHaveLength(30);
    expect(many.failures!.every((x) => x.kind === 'outside_lot')).toBe(true);
  });

  it('names the item an overlap collides with and keeps the original code', () => {
    const f = rejected({ structures: [{ name: 'Overlapper', type: 'shed', polygon: box(3, 3, 5, 5) }] }).failures!;
    expect(f).toHaveLength(1);
    expect(f[0]!.kind).toBe('overlap');
    expect(f[0]!.code).toBe('structure_overlap');
    expect(f[0]!.details?.conflictsWith).toBe('House');
    expect(f[0]!.suggestion).toBeTruthy();
  });

  it('gives a kept item removal as kept_item', () => {
    const f = rejected({ remove: ['st-house'] }).failures!;
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ item: 'House', itemType: 'structure', kind: 'kept_item', code: 'item_kept' });
  });

  it('gives the per-plant counts that fit for does_not_fit', () => {
    const f = rejected({ beds: [{ name: 'Tiny herbs', polygon: box(1, 8, 2, 9), plants: [{ plantId: 'chives', count: 40 }] }] }).failures!;
    expect(f).toHaveLength(1);
    expect(f[0]!.kind).toBe('does_not_fit');
    const counts = f[0]!.details!.fitCounts as Array<{ plantId: string; requested: number; fits: number }>;
    expect(counts).toHaveLength(1);
    expect(counts[0]!.plantId).toBe('chives');
    expect(counts[0]!.requested).toBe(40);
    expect(counts[0]!.fits).toBeGreaterThanOrEqual(0);
    expect(counts[0]!.fits).toBeLessThan(40);
  });

  it('gives the bed hours and plants that fit for plant_sun_mismatch, and those plants are accepted', () => {
    const r = rejected({ beds: [{ name: 'Sun bed', polygon: SUN_BED, plants: [{ plantId: BAD_PLANT, count: 1 }] }] });
    expect(r.kind).toBe('plant_sun_mismatch');
    expect(r.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
    const f = r.failures!;
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ item: 'Sun bed', itemType: 'bed', kind: 'plant_sun_mismatch' });
    const d = f[0]!.details!;
    expect(typeof d.bedWinterHours).toBe('number');
    expect(typeof d.bedSummerHours).toBe('number');
    expect(d.plantId).toBe(BAD_PLANT);
    expect(d.provisional).toBeUndefined();
    const ids = d.suggestedPlantIds as string[];
    expect(ids.length).toBeLessThanOrEqual(3);
    expect(ids).not.toContain(BAD_PLANT);
    expect(f[0]!.suggestion).toBeTruthy();
    for (const id of ids) {
      expect(catalogue.getPlant(id), id).toBeDefined();
      // Each suggested plant is accepted in the same bed.
      const again = applyLayout(
        makeDraft(),
        { beds: [{ name: 'Sun bed', polygon: SUN_BED, plants: [{ plantId: id, count: 1 }] }] },
        catalogue,
        newDesignId,
        YEAR,
      );
      expect(again.ok, `${id}: ${again.ok ? '' : again.message}`).toBe(true);
    }
  });

  it('marks a sun mismatch provisional when other items failed', () => {
    const f = rejected({
      structures: [{ name: 'Bad shed', type: 'shed', polygon: box(30, 30, 32, 32) }],
      beds: [{ name: 'Sun bed', polygon: SUN_BED, plants: [{ plantId: BAD_PLANT, count: 1 }] }],
    }).failures!;
    expect(f.map((x) => x.kind)).toEqual(['outside_lot', 'plant_sun_mismatch']);
    expect(f[1]!.details!.provisional).toBe(true);
  });

  it('has no failures field on an accepted layout', () => {
    const r = applyLayout(
      makeDraft(),
      { beds: [{ name: 'Herbs', polygon: box(1, 8, 7, 12), plants: [{ plantId: 'chives', count: 2 }] }] },
      catalogue,
      newDesignId,
      YEAR,
    );
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect('failures' in r).toBe(false);
  });
});

describe('a roof inside a patio', () => {
  const patioAt = (): Point[] => {
    const found = findSpot(makeDraft(), { width: 4, depth: 3 }, YEAR);
    if (!found.ok || found.candidates.length === 0) throw new Error('find_spot gave no patio spot');
    const c = found.candidates[0]!;
    return box(c.x, c.y, c.x + c.width, c.y + c.depth);
  };
  /** The left half of a rectangle. */
  const leftHalf = (r: Point[]): Point[] => box(r[0]![0], r[0]![1], (r[0]![0] + r[1]![0]) / 2, r[2]![1]);

  it.each(['louvred_roof', 'gazebo'] as const)('accepts a patio from find_spot with a %s wholly inside it', (type) => {
    const patio = patioAt();
    const r = applyLayout(
      makeDraft(),
      {
        structures: [
          { name: 'Patio', type: 'patio', polygon: patio },
          { name: 'Cover', type, polygon: leftHalf(patio) },
        ],
      },
      catalogue,
      newDesignId,
      YEAR,
    );
    expect(r.ok, JSON.stringify(r)).toBe(true);
    if (r.ok) expect(r.design.structures.map((s) => s.name)).toEqual(expect.arrayContaining(['Patio', 'Cover']));
  });

  it('still rejects a roof that overlaps a shed, as an overlap that names the shed', () => {
    const f = rejected({ structures: [{ name: 'Cover', type: 'louvred_roof', polygon: box(15, 1.5, 17, 3.5) }] }).failures!;
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ item: 'Cover', kind: 'overlap' });
    expect(f[0]!.details!.conflictsWith).toBe('Shed');
  });
});

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
  _meta?: Record<string, unknown>;
};

describe('apply_layout tool result', () => {
  let dir: string;
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-failures-'));
    await writeFile(path.join(dir, `${DRAFT_ID}.json`), JSON.stringify(makeDraft(), null, 2));
    const store = new DesignStore(dir);
    await store.init();
    const server = createServer(store, catalogue);
    const [ct, st] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([server.connect(st), client.connect(ct)]);
    // As the backend does at startup: this caches the output schemas, so the client validates
    // structuredContent of every result, error results included.
    await client.listTools();
    closeAll = async () => {
      await client.close();
      await server.close();
    };
  });

  afterAll(async () => {
    await closeAll();
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  const call = (layout: unknown) => client.callTool({ name: 'apply_layout', arguments: { design_id: DRAFT_ID, layout } }) as Promise<Res>;

  it('keeps the capped message first and puts the whole failures list in the model-visible text', async () => {
    const pure = rejected(manyProblems());
    const r = await call(manyProblems());
    expect(r.isError).toBe(true);
    expect(r._meta?.code).toBe('invalid_layout');
    const blocks = r.content!;
    expect(blocks[0]!.text).toBe(pure.message);
    expect(blocks[0]!.text!.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
    expect(blocks).toHaveLength(2);
    expect(r.structuredContent).toBeUndefined();
    const listed = JSON.parse(blocks[1]!.text!) as { failures: Failure[] };
    expect(listed.failures.map((f) => f.item)).toEqual(['Front bed', 'Bad shed', 'Overlapper', 'Shed', 'Tiny herbs', 'Sun bed']);
    expect(blocks.map((b) => b.text).join('\n')).toContain('"failures"');
  });

  it('gives a failure result without extra blocks when the error has no failures list', async () => {
    const r = await client.callTool({ name: 'apply_layout', arguments: { design_id: 'not-a-design', layout: {} } }) as Res;
    expect(r.isError).toBe(true);
    expect(r.content).toHaveLength(1);
  });

  it('has no failures on an accepted layout', async () => {
    const r = await call({ beds: [{ name: 'Herbs', polygon: box(1, 8, 7, 12), plants: [{ plantId: 'chives', count: 2 }] }] });
    expect(r.isError, r.content?.[0]?.text).toBeFalsy();
    expect(r.structuredContent && 'failures' in r.structuredContent).toBe(false);
  });
});
