// Task 14.1 (designer): failing-first tests for apply_layout.
// Expected to fail until task 14.2 adds fitShortfallMessage (src/messages.ts) and the arrange_bed wording,
// and task 14.3 adds src/applyLayout.ts and registers apply_layout.
// Assumed signatures (design.md section 6):
//   applyLayout(design, layout, catalogue, idFactory) => { ok: true, design } | { ok: false, kind, message }
//   fitShortfallMessage(bedName, requested: Record<plantId, number>, fits: Record<plantId, number>) => string
//   layout bed footprint: `polygon`, or `rect: { width, depth, along, position }`.
// Tool result on success: the stored Design with the check_design result under `check`.
// Requirements: 5.4, 5.5, 6.1 to 6.12, 9.13.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { applyLayout } from './applyLayout.js';
import { newDesignId } from './ids.js';
import { fitShortfallMessage, MAX_MESSAGE_LENGTH } from './messages.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const DRAFT_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const ORIGINAL_ID = '7f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a22';
const PLAIN_ID = '8f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a33';

const box = (x0: number, y0: number, x1: number, y1: number): Array<[number, number]> => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

// `null` means "not a draft". (A default parameter would turn an explicit `undefined` back into ORIGINAL_ID.)
const makeDraft = (id = DRAFT_ID, draftOf: string | null = ORIGINAL_ID): Design =>
  ({
    id,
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
    trees: [
      { id: 'tr-kept', name: 'Palm', position: [16, 16], height: 3, spread: 2, kind: 'palm', castsShade: true, keep: true },
    ],
    hasPets: false,
    ...(draftOf === null ? {} : { draftOf }),
  }) as unknown as Design;

const goodLayout = () => ({
  structures: [{ name: 'Patio', type: 'patio', polygon: box(14, 6, 18, 9) }],
  lawns: [{ polygon: box(7, 14, 9, 19) }],
  trees: [{ name: 'Mango', position: [8, 8], height: 4, spread: 3, kind: 'broadleaf' }],
  beds: [
    {
      name: 'Herbs',
      polygon: box(1, 8, 7, 12),
      edging: 'brick',
      plants: [
        { plantId: 'chives', count: 2 },
        { plantId: 'basil', count: 2 },
        { plantId: 'cherry_tomato', count: 1 },
      ],
    },
    { name: 'Edge bed', rect: { width: 3, depth: 1.5, along: 'north', position: 'centre' }, plants: [] },
  ],
  remove: ['st-shed', 'bd-old'],
});

describe('fitShortfallMessage', () => {
  it('names the bed, states the counts that fit, suggests removing plants or enlarging the bed', () => {
    const msg = fitShortfallMessage('Herbs', { chives: 5, basil: 3 }, { chives: 4, basil: 1 });
    expect(msg).toContain('Herbs');
    expect(msg).toContain('chives');
    expect(msg).toContain('basil');
    expect(msg).toMatch(/4/);
    expect(msg).toMatch(/\b1\b/);
    expect(msg).toMatch(/remov/i);
    expect(msg).toMatch(/enlarg/i);
    expect(msg).not.toContain('Nothing was moved');
    expect(msg).not.toContain('do not fit in rows');
    expect(msg.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
  });
});

describe('applyLayout (pure)', () => {
  const catalogue = loadCatalogue();

  it('returns a new Design with every layout item and never mutates its input', () => {
    const draft = makeDraft();
    const before = structuredClone(draft);
    const r = applyLayout(draft, goodLayout() as never, catalogue, newDesignId);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    expect(draft).toEqual(before);
    if (!r.ok) return;
    const d = r.design;
    expect(d.structures.map((s) => s.name)).toEqual(expect.arrayContaining(['House', 'Patio']));
    expect(d.structures.some((s) => s.name === 'Shed')).toBe(false); // removed
    expect(d.structures.filter((s) => s.type === 'lawn')).toHaveLength(1); // lawns are structures of type lawn
    expect(d.beds.map((b) => b.name).sort()).toEqual(['Edge bed', 'Front bed', 'Herbs']);
    expect(d.trees?.map((t) => t.name).sort()).toEqual(['Mango', 'Palm']);
  });

  it('rejects a layout without changing the input and names every failing item', () => {
    const draft = makeDraft();
    const before = structuredClone(draft);
    const layout = {
      structures: [{ name: 'Bad1', type: 'shed', polygon: box(30, 30, 32, 32) }],
      trees: [{ name: 'Bad2', position: [50, 50], height: 3, spread: 2, kind: 'palm' }],
      beds: [{ name: 'Good', polygon: box(1, 8, 4, 11), plants: [] }],
    };
    const r = applyLayout(draft, layout as never, catalogue, newDesignId);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain('Bad1');
      expect(r.message).toContain('Bad2');
      expect(r.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
    }
    expect(draft).toEqual(before);
  });

  it('caps a long multi-item error at MAX_MESSAGE_LENGTH', () => {
    const structures = Array.from({ length: 30 }, (_, i) => ({
      name: `Far away structure number ${i}`,
      type: 'shed',
      polygon: box(100 + i, 100, 101 + i, 101),
    }));
    const r = applyLayout(makeDraft(), { structures } as never, catalogue, newDesignId);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message.length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH);
  });

  it('accepts a new bed that contains a kept tree and leaves the tree unchanged', () => {
    const draft = makeDraft();
    const r = applyLayout(
      draft,
      { beds: [{ name: 'Palm bed', polygon: box(15, 15, 17.5, 17.5), plants: [] }] } as never,
      catalogue,
      newDesignId,
    );
    expect(r.ok, JSON.stringify(r)).toBe(true);
    if (r.ok) expect(r.design.trees).toEqual(draft.trees);
  });

  it('rejects removing a kept structure, bed or tree and names it', () => {
    for (const [id, name] of [
      ['st-house', 'House'],
      ['bd-kept', 'Front bed'],
      ['tr-kept', 'Palm'],
    ]) {
      const r = applyLayout(makeDraft(), { remove: [id] } as never, catalogue, newDesignId);
      expect(r.ok, id).toBe(false);
      if (!r.ok) expect(r.message, id).toContain(name);
    }
  });

  it('rejects a new structure or bed that covers a kept bed or kept structure and names the kept item', () => {
    const coverStructure = applyLayout(
      makeDraft(),
      { structures: [{ name: 'Big patio', type: 'patio', polygon: box(9, 9, 14, 14) }] } as never,
      catalogue,
      newDesignId,
    );
    expect(coverStructure.ok).toBe(false);
    if (!coverStructure.ok) expect(coverStructure.message).toContain('Front bed');

    const coverBed = applyLayout(
      makeDraft(),
      { beds: [{ name: 'Over house', polygon: box(1, 1, 7, 7), plants: [] }] } as never,
      catalogue,
      newDesignId,
    );
    expect(coverBed.ok).toBe(false);
    if (!coverBed.ok) expect(coverBed.message).toContain('House');
  });

  it('rejects a new item that reuses a kept item name (a move by re-adding) and names it', () => {
    const r = applyLayout(
      makeDraft(),
      { structures: [{ name: 'House', type: 'house', polygon: box(8, 2, 12, 6) }] } as never,
      catalogue,
      newDesignId,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toContain('House');
  });

  it('places bed plants with the tallest to the south (page bottom when northAngle is 0)', () => {
    const r = applyLayout(makeDraft(), goodLayout() as never, catalogue, newDesignId);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    if (!r.ok) return;
    const herbs = r.design.beds.find((b) => b.name === 'Herbs')!;
    expect(herbs.edging).toBe('brick');
    const ps = r.design.plantPlacements.filter((p) => p.bedId === herbs.id);
    expect(ps).toHaveLength(5);
    expect(ps.filter((p) => p.plantId === 'chives')).toHaveLength(2);
    const y = (id: string) => ps.filter((p) => p.plantId === id).map((p) => p.position[1]);
    const tomato = y('cherry_tomato')[0]!;
    expect(tomato).toBeLessThanOrEqual(Math.min(...y('basil'), ...y('chives')));
    expect(Math.max(...y('basil'))).toBeLessThanOrEqual(Math.min(...y('chives')));
  });

  it('builds a bed from {width, depth, along, position} touching the named side of the lot', () => {
    const r = applyLayout(makeDraft(), goodLayout() as never, catalogue, newDesignId);
    expect(r.ok, JSON.stringify(r)).toBe(true);
    if (!r.ok) return;
    const edge = r.design.beds.find((b) => b.name === 'Edge bed')!;
    const ys = edge.polygon.map((p) => p[1]);
    const xs = edge.polygon.map((p) => p[0]);
    expect(Math.max(...ys)).toBeCloseTo(20, 5); // north is the top of the page
    expect(Math.min(...ys)).toBeCloseTo(18.5, 5);
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(3, 5);
  });

  it('rejects a bed whose plants do not fit, naming the bed and the per-plant counts that fit', () => {
    const draft = makeDraft();
    const before = structuredClone(draft);
    const r = applyLayout(
      draft,
      { beds: [{ name: 'Tiny herbs', polygon: box(1, 8, 2, 9), plants: [{ plantId: 'chives', count: 40 }] }] } as never,
      catalogue,
      newDesignId,
    );
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.message).toContain('Tiny herbs');
      expect(r.message).toContain('chives');
      expect(r.message).toMatch(/40/);
      expect(r.message).toMatch(/remov/i);
      expect(r.message).toMatch(/enlarg/i);
      expect(r.message).not.toContain('Nothing was moved');
    }
    expect(draft).toEqual(before);
  });

  it('reports not_a_draft first for a Design without draftOf, even when the layout is malformed', () => {
    const r = applyLayout(makeDraft(PLAIN_ID, null), { beds: 'nonsense', structures: 5 } as never, catalogue, newDesignId);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe('not_a_draft');
  });
});

// ---------------------------------------------------------------------------------------------
// apply_layout and arrange_bed through the real SDK client over an in-memory transport.

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
  _meta?: Record<string, unknown>;
};

describe('apply_layout tool', () => {
  let dir: string;
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-layout-'));
    await writeFile(path.join(dir, `${DRAFT_ID}.json`), JSON.stringify(makeDraft(), null, 2));
    await writeFile(path.join(dir, `${PLAIN_ID}.json`), JSON.stringify(makeDraft(PLAIN_ID, null), null, 2));
    const store = new DesignStore(dir);
    await store.init();
    const server = createServer(store, loadCatalogue());
    const [ct, st] = InMemoryTransport.createLinkedPair();
    client = new Client({ name: 'test', version: '0.0.0' });
    await Promise.all([server.connect(st), client.connect(ct)]);
    closeAll = async () => {
      await client.close();
      await server.close();
    };
  });

  afterEach(async () => {
    await closeAll();
    await rm(dir, { recursive: true, force: true });
  });

  const call = (name: string, args: Record<string, unknown>) =>
    client.callTool({ name, arguments: args }) as Promise<Res>;
  const stored = (id: string) => readFile(path.join(dir, `${id}.json`), 'utf8');
  const text = (r: Res) => r.content?.[0]?.text ?? '';

  it('is listed with a description and an output schema', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'apply_layout');
    expect(tool, 'apply_layout is not registered').toBeDefined();
    expect(tool!.description ?? '').not.toBe('');
    expect(tool!.outputSchema).toBeDefined();
  });

  it('returns not_a_draft first for a non-draft, even with a malformed layout, and saves nothing', async () => {
    const before = await stored(PLAIN_ID);
    for (const layout of [goodLayout(), { beds: 'nonsense' }, 7]) {
      const r = await call('apply_layout', { design_id: PLAIN_ID, layout });
      expect(r.isError).toBe(true);
      expect(r._meta?.code).toBe('not_a_draft');
    }
    expect(await stored(PLAIN_ID)).toBe(before);
  });

  it('applies a valid layout, saves it, and returns the stored Design with the check_design result', async () => {
    const r = await call('apply_layout', { design_id: DRAFT_ID, layout: goodLayout() });
    expect(r.isError, text(r)).toBeFalsy();
    // final-touches: the result may also carry `notes` (an under-planted bed). The Herbs bed here is sparse,
    // so the note is there; everything else in the result is still the stored Design plus check.
    const { check, notes, ...design } = r.structuredContent!;
    expect(design).toEqual(JSON.parse(await stored(DRAFT_ID)));
    expect(notes).toEqual([expect.stringContaining('"Herbs" is about')]);
    expect((design as unknown as Design).beds.map((b) => b.name)).toContain('Herbs');
    expect(check).toBeDefined();
    const direct = await call('check_design', { design_id: DRAFT_ID });
    expect(check).toEqual(direct.structuredContent);
  });

  it('rejects a layout with one bad item, names every failing item, and leaves the stored Design unchanged', async () => {
    const before = await stored(DRAFT_ID);
    const layout = {
      ...goodLayout(),
      structures: [
        { name: 'Patio', type: 'patio', polygon: box(14, 6, 18, 9) },
        { name: 'Bad1', type: 'shed', polygon: box(30, 30, 32, 32) },
      ],
      trees: [{ name: 'Bad2', position: [50, 50], height: 3, spread: 2, kind: 'palm' }],
    };
    const r = await call('apply_layout', { design_id: DRAFT_ID, layout });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('Bad1');
    expect(text(r)).toContain('Bad2');
    expect(text(r).length).toBeLessThanOrEqual(MAX_MESSAGE_LENGTH + 100);
    expect(await stored(DRAFT_ID)).toBe(before);
  });

  it('rejects removing a kept structure or bed, names it, and saves nothing', async () => {
    const before = await stored(DRAFT_ID);
    for (const [id, name] of [
      ['st-house', 'House'],
      ['bd-kept', 'Front bed'],
    ]) {
      const r = await call('apply_layout', { design_id: DRAFT_ID, layout: { remove: [id] } });
      expect(r.isError, id).toBe(true);
      expect(text(r), id).toContain(name);
    }
    expect(await stored(DRAFT_ID)).toBe(before);
  });

  it('accepts a new bed over a kept tree and keeps the tree', async () => {
    const r = await call('apply_layout', {
      design_id: DRAFT_ID,
      layout: { beds: [{ name: 'Palm bed', polygon: box(15, 15, 17.5, 17.5), plants: [] }] },
    });
    expect(r.isError, text(r)).toBeFalsy();
    const saved = JSON.parse(await stored(DRAFT_ID)) as Design;
    expect(saved.trees).toEqual(makeDraft().trees);
  });

  it('rejects a bed whose plants do not fit with the new wording and saves nothing', async () => {
    const before = await stored(DRAFT_ID);
    const r = await call('apply_layout', {
      design_id: DRAFT_ID,
      layout: { beds: [{ name: 'Tiny herbs', polygon: box(1, 8, 2, 9), plants: [{ plantId: 'chives', count: 40 }] }] },
    });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain('Tiny herbs');
    expect(text(r)).not.toContain('Nothing was moved');
    expect(await stored(DRAFT_ID)).toBe(before);
  });

  it('arrange_bed uses the shared fit-shortfall wording in place of "do not fit in rows"', async () => {
    const crowded = makeDraft();
    crowded.beds = [{ id: 'bd-tiny', name: 'Tiny', polygon: box(10, 10, 11, 11), surface: 'mulch' }];
    crowded.plantPlacements = [
      { id: 'pl-1', plantId: 'meyer_lemon', bedId: 'bd-tiny', position: [10.5, 10.5], spread: 2 },
      { id: 'pl-2', plantId: 'meyer_lemon', bedId: 'bd-tiny', position: [10.5, 10.6], spread: 2 },
    ];
    await writeFile(path.join(dir, `${DRAFT_ID}.json`), JSON.stringify(crowded, null, 2));
    // A fresh server so the store reads the rewritten file.
    const store = new DesignStore(dir);
    await store.init();
    const server = createServer(store, loadCatalogue());
    const [ct, st] = InMemoryTransport.createLinkedPair();
    const c2 = new Client({ name: 'test2', version: '0.0.0' });
    await Promise.all([server.connect(st), c2.connect(ct)]);
    try {
      const r = (await c2.callTool({ name: 'arrange_bed', arguments: { design_id: DRAFT_ID, bed_id: 'bd-tiny' } })) as Res;
      expect(r.isError).toBe(true);
      expect(r._meta?.code).toBe('does_not_fit');
      const msg = text(r);
      expect(msg).toContain('Tiny');
      expect(msg).toMatch(/meyer_lemon|Meyer lemon/i);
      expect(msg).toMatch(/remov/i);
      expect(msg).toMatch(/enlarg/i);
      expect(msg).not.toContain('do not fit in rows');
      expect(msg).not.toContain('Nothing was moved');
    } finally {
      await c2.close();
      await server.close();
    }
  });
});
