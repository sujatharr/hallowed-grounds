// Task 13.1 (designer): failing-first tests for Drafts (pure functions and the create_draft tool).
// Expected to fail until task 13.2 adds src/drafts.ts, registers create_draft and adds draftOf to list_designs.
// Assumed signatures (design.md section 5): createDraft(design, name, newId) => { ok: true, design },
// assertIsDraft(design) => { ok: true } | { ok: false, kind: 'not_a_draft', message },
// draftLabel(summary, original?) => string.
// Requirements: 5.1, 5.2, 5.3, 5.4, 5.7, 5.8, 9.19.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assertIsDraft, createDraft, draftLabel } from './drafts.js';
import { isValidDesignId } from './ids.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const OTHER_ID = '7f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a22';
const MISSING_ID = '8b1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a33';
const NEW_ID = '9b1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a44';

const square = (x: number, y: number, s: number) => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

const makeDesign = (id = ID, name = 'My yard'): Design =>
  ({
    id,
    name,
    postcode: '4000',
    northAngle: 90,
    lotBoundary: square(0, 0, 30),
    structures: [
      { id: 's1', name: 'House', type: 'house', polygon: square(2, 2, 6), height: 4, keep: true },
      { id: 's2', name: 'Shed', type: 'shed', polygon: square(20, 20, 2), height: 2 },
    ],
    beds: [
      { id: 'b1', name: 'Front bed', polygon: square(10, 10, 3), surface: 'mulch', edging: 'brick', keep: true },
      { id: 'b2', name: 'Side bed', polygon: square(15, 10, 3), surface: 'mulch' },
    ],
    plantPlacements: [{ id: 'p1', plantId: 'lavender', bedId: 'b1', position: [11, 11], spread: 0.6, keep: true }],
    trees: [
      { id: 't1', name: 'Palm', position: [25, 5], height: 3, spread: 2, kind: 'palm', castsShade: true, keep: true },
    ],
    areas: [{ id: 'a1', name: 'front_yard', x: 0, y: 0, width: 10, depth: 5 }],
    windows: [{ id: 'w1', name: 'Kitchen', structureId: 's1', position: [2, 4], facing: 'west' }],
    hasPets: true,
    brief: { maintenance: 'low', styles: [{ styleId: 'coastal' }], fragrance: true, wishes: 'Shade' },
  }) as unknown as Design;

describe('createDraft', () => {
  it('returns a deep copy with the new id and name, and draftOf set to the source id', () => {
    const source = makeDesign();
    const r = createDraft(source, 'Draft one', NEW_ID);
    expect(r.ok).toBe(true);
    const d = r.design;
    expect(d.id).toBe(NEW_ID);
    expect(d.name).toBe('Draft one');
    expect(d.draftOf).toBe(ID);
    for (const key of [
      'beds',
      'structures',
      'plantPlacements',
      'trees',
      'areas',
      'windows',
      'hasPets',
      'brief',
      'postcode',
      'northAngle',
      'lotBoundary',
    ] as const) {
      expect(d[key], key).toEqual(source[key]);
    }
    expect(d.beds.every((b, i) => b.keep === source.beds[i].keep)).toBe(true);
    expect(d.structures[0].keep).toBe(true);
    expect(d.trees?.[0].keep).toBe(true);
    expect(d.plantPlacements[0].keep).toBe(true);
  });

  it('never changes the source, even when the draft is edited afterwards', () => {
    const source = makeDesign();
    const before = structuredClone(source);
    const r = createDraft(source, 'Draft one', NEW_ID);
    expect(source).toEqual(before);
    const d = r.design;
    d.beds[0].polygon[0][0] = 99;
    d.beds.push({ id: 'b3', name: 'New', polygon: square(1, 1, 1), surface: 'mulch' } as never);
    d.structures[0].name = 'Changed';
    d.trees![0].position[0] = 99;
    d.plantPlacements.length = 0;
    d.brief!.styles![0].styleId = 'cottage';
    d.areas![0].name = 'changed';
    d.windows![0].facing = 'east';
    d.lotBoundary[0][0] = 99;
    expect(source).toEqual(before);
  });
});

describe('assertIsDraft', () => {
  it('returns not_a_draft for a Design without draftOf', () => {
    const r = assertIsDraft(makeDesign());
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('not_a_draft');
      expect(r.message.length).toBeGreaterThan(0);
    }
  });

  it('accepts a Design with draftOf', () => {
    expect(assertIsDraft({ ...makeDesign(), draftOf: OTHER_ID })).toEqual({ ok: true });
  });
});

describe('draftLabel', () => {
  it('gives "<name> (draft of <original name>)" when the original is present', () => {
    const original = { id: ID, name: 'My yard' };
    const draft = { id: NEW_ID, name: 'Resort look', draftOf: ID };
    expect(draftLabel(draft, original)).toBe('Resort look (draft of My yard)');
  });

  it("gives the Draft's own name when the original is missing", () => {
    const draft = { id: NEW_ID, name: 'Resort look', draftOf: ID };
    expect(draftLabel(draft, undefined)).toBe('Resort look');
    expect(draftLabel(draft)).toBe('Resort look');
  });

  it('gives the plain name for a Design that is not a Draft', () => {
    expect(draftLabel({ id: ID, name: 'My yard' })).toBe('My yard');
  });
});

// ---------------------------------------------------------------------------------------------
// create_draft and list_designs, through the real SDK client over an in-memory transport.

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
  _meta?: Record<string, unknown>;
};

describe('create_draft and list_designs tools', () => {
  let dir: string;
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-drafts-'));
    await writeFile(path.join(dir, `${ID}.json`), JSON.stringify(makeDesign(), null, 2));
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
    const tool = tools.find((t) => t.name === 'create_draft');
    expect(tool, 'create_draft is not registered').toBeDefined();
    expect(tool!.description ?? '').not.toBe('');
    expect(tool!.outputSchema).toBeDefined();
  });

  it('saves only the new Design and leaves the stored original unchanged', async () => {
    const before = await stored(ID);
    const r = await call('create_draft', { design_id: ID, name: 'Draft one' });
    expect(r.isError, text(r)).toBeFalsy();
    const draft = r.structuredContent as unknown as Design;
    expect(draft.name).toBe('Draft one');
    expect(draft.draftOf).toBe(ID);
    expect(draft.id).not.toBe(ID);
    expect(isValidDesignId(draft.id)).toBe(true);
    expect(draft.beds).toEqual(makeDesign().beds);
    expect(draft.brief).toEqual(makeDesign().brief);
    expect(draft.hasPets).toBe(true);
    expect(await stored(ID)).toBe(before);
    expect(JSON.parse(await stored(draft.id))).toEqual(draft);
  });

  it('returns design_not_found for an unknown design id and saves nothing', async () => {
    const r = await call('create_draft', { design_id: MISSING_ID, name: 'Draft' });
    expect(r.isError).toBe(true);
    expect(r._meta?.code).toBe('design_not_found');
    const list = await call('list_designs', {});
    expect((list.structuredContent as { designs: unknown[] }).designs).toHaveLength(1);
  });

  it('includes draftOf in the list_designs summary of a Draft only', async () => {
    const created = await call('create_draft', { design_id: ID, name: 'Draft one' });
    const draftId = (created.structuredContent as unknown as Design).id;
    const list = await call('list_designs', {});
    const designs = (list.structuredContent as { designs: Array<Record<string, unknown>> }).designs;
    expect(designs).toHaveLength(2);
    const original = designs.find((d) => d.id === ID)!;
    const draft = designs.find((d) => d.id === draftId)!;
    expect(draft.draftOf).toBe(ID);
    expect(original).toEqual({ id: ID, name: 'My yard', postcode: '4000' });
    expect('draftOf' in original).toBe(false);
  });

  it('still lists Designs saved before this feature, without draftOf', async () => {
    const legacy = makeDesign(OTHER_ID, 'Old design') as Partial<Design>;
    delete legacy.brief;
    delete legacy.draftOf;
    await writeFile(path.join(dir, `${OTHER_ID}.json`), JSON.stringify(legacy, null, 2));
    // A fresh server over the same directory sees the file written before it started.
    const store = new DesignStore(dir);
    await store.init();
    const server = createServer(store, loadCatalogue());
    const [ct, st] = InMemoryTransport.createLinkedPair();
    const c2 = new Client({ name: 'test2', version: '0.0.0' });
    await Promise.all([server.connect(st), c2.connect(ct)]);
    try {
      const list = (await c2.callTool({ name: 'list_designs', arguments: {} })) as Res;
      const designs = (list.structuredContent as { designs: Array<Record<string, unknown>> }).designs;
      const old = designs.find((d) => d.id === OTHER_ID);
      expect(old).toEqual({ id: OTHER_ID, name: 'Old design', postcode: '4000' });
      expect(designs.find((d) => d.id === ID)).toBeDefined();
    } finally {
      await c2.close();
      await server.close();
    }
  });
});
