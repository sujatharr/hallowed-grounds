// Task 5.1 (designer): failing-first tests for the Brief (pure functions and the set_brief tool).
// Expected to fail until task 5.2 adds src/brief.ts and registers set_brief.
// Assumed signature (task 5.2): setBrief(design, brief: unknown, styleIds: readonly string[]).
// Requirements: 1.2 to 1.7, 1.9, 1.10, 1.11, 9.14.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { effectiveStyleFor, setBrief } from './brief.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Brief, Design } from './types.js';

const ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const MISSING_ID = '8b1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a33';
const STYLE_IDS = ['coastal', 'cottage', 'modern_native'];

const square = (x: number, y: number, s: number) => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

const makeDesign = (hasPets = false): Design =>
  ({
    id: ID,
    name: 'Brief',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: square(0, 0, 30),
    structures: [],
    beds: [],
    plantPlacements: [],
    areas: [
      { id: 'a1', name: 'front_yard', x: 0, y: 0, width: 10, depth: 5 },
      { id: 'a2', name: 'backyard', x: 0, y: 10, width: 10, depth: 10 },
    ],
    hasPets,
  }) as unknown as Design;

const validBrief = (): Brief => ({
  styles: [{ styleId: 'coastal' }, { area: 'front_yard', styleId: 'cottage' }],
  uses: ['entertaining'],
  maintenance: 'low',
  fragrance: true,
  wishes: 'Shady reading corner',
  keepNotes: 'Keep the palms',
});

describe('setBrief', () => {
  it('replaces design.brief and leaves hasPets unchanged', () => {
    for (const hasPets of [true, false]) {
      const design = makeDesign(hasPets);
      const r = setBrief(design, validBrief(), STYLE_IDS);
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.design.brief).toEqual(validBrief());
        expect(r.design.hasPets).toBe(hasPets);
        expect(r.design.brief).not.toHaveProperty('hasPets');
      }
    }
  });

  it('replaces an earlier brief wholesale', () => {
    const first = setBrief(makeDesign(), validBrief(), STYLE_IDS);
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const second = setBrief(first.design, { maintenance: 'high' }, STYLE_IDS);
    expect(second.ok).toBe(true);
    if (second.ok) expect(second.design.brief).toEqual({ maintenance: 'high' });
  });

  it('gives the same result when called twice with the same brief', () => {
    const once = setBrief(makeDesign(), validBrief(), STYLE_IDS);
    expect(once.ok).toBe(true);
    if (!once.ok) return;
    const twice = setBrief(once.design, validBrief(), STYLE_IDS);
    expect(twice.ok).toBe(true);
    if (twice.ok) expect(twice.design).toEqual(once.design);
  });

  it('does not mutate the design it was given', () => {
    const design = makeDesign();
    const copy = structuredClone(design);
    setBrief(design, validBrief(), STYLE_IDS);
    expect(design).toEqual(copy);
  });

  const reject = (brief: unknown, pattern: RegExp) => {
    const design = makeDesign();
    const copy = structuredClone(design);
    const r = setBrief(design, brief, STYLE_IDS);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.kind).toBe('invalid_brief');
      expect(r.message).toMatch(pattern);
    }
    expect(design).toEqual(copy);
  };

  it('rejects a missing maintenance and names the field', () => {
    reject({ fragrance: true }, /maintenance/);
  });

  it.each(['extreme', 'LOW', '', 3, null])('rejects maintenance value %j and names the field', (m) => {
    reject({ maintenance: m }, /maintenance/);
  });

  it('rejects an unknown styleId and lists the valid style ids', () => {
    reject({ maintenance: 'low', styles: [{ styleId: 'brutalist' }] }, /styleId/);
    const r = setBrief(makeDesign(), { maintenance: 'low', styles: [{ styleId: 'brutalist' }] }, STYLE_IDS);
    if (!r.ok) for (const id of STYLE_IDS) expect(r.message).toContain(id);
  });

  it('rejects an unknown area and lists the Area names of the design', () => {
    const brief = { maintenance: 'low', styles: [{ area: 'moon_garden', styleId: 'coastal' }] };
    reject(brief, /area/);
    const r = setBrief(makeDesign(), brief, STYLE_IDS);
    if (!r.ok) {
      expect(r.message).toContain('front_yard');
      expect(r.message).toContain('backyard');
    }
  });

  it.each(['wishes', 'keepNotes'])('rejects %s over 500 characters and names the field and limit', (field) => {
    reject({ maintenance: 'low', [field]: 'a'.repeat(501) }, new RegExp(`${field}[\\s\\S]*500|500[\\s\\S]*${field}`));
  });

  it.each(['wishes', 'keepNotes'])('accepts %s of exactly 500 characters', (field) => {
    const r = setBrief(makeDesign(), { maintenance: 'low', [field]: 'a'.repeat(500) }, STYLE_IDS);
    expect(r.ok).toBe(true);
  });
});

describe('effectiveStyleFor', () => {
  it('returns undefined when there is no brief or no styles', () => {
    expect(effectiveStyleFor(undefined, 'front_yard')).toBeUndefined();
    expect(effectiveStyleFor({ maintenance: 'low' }, 'front_yard')).toBeUndefined();
  });

  it('returns the entry for the named area', () => {
    const brief: Brief = {
      maintenance: 'low',
      styles: [{ styleId: 'coastal' }, { area: 'front_yard', styleId: 'cottage' }],
    };
    expect(effectiveStyleFor(brief, 'front_yard')).toBe('cottage');
  });

  it('falls back to the entry without an area', () => {
    const brief: Brief = {
      maintenance: 'low',
      styles: [{ styleId: 'coastal' }, { area: 'front_yard', styleId: 'cottage' }],
    };
    expect(effectiveStyleFor(brief, 'backyard')).toBe('coastal');
  });

  it('treats an unknown area name like any area without its own entry', () => {
    const withOverall: Brief = { maintenance: 'low', styles: [{ styleId: 'coastal' }] };
    expect(effectiveStyleFor(withOverall, 'no_such_area')).toBe('coastal');
    const onlyArea: Brief = { maintenance: 'low', styles: [{ area: 'front_yard', styleId: 'cottage' }] };
    expect(effectiveStyleFor(onlyArea, 'no_such_area')).toBeUndefined();
    expect(effectiveStyleFor(onlyArea, 'backyard')).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------------------------
// set_brief tool, through the real SDK client over an in-memory transport.
// The server loads the real Style catalogue (task 8.3): real ids are accepted, bogus ids are rejected.

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
  _meta?: Record<string, unknown>;
};

describe('set_brief tool', () => {
  let dir: string;
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-brief-'));
    await writeFile(path.join(dir, `${ID}.json`), JSON.stringify(makeDesign(true), null, 2));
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

  const call = (args: Record<string, unknown>) =>
    client.callTool({ name: 'set_brief', arguments: args }) as Promise<Res>;
  const stored = () => readFile(path.join(dir, `${ID}.json`), 'utf8');
  const text = (r: Res) => r.content?.[0]?.text ?? '';

  it('is listed with a description and an output schema', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'set_brief');
    expect(tool, 'set_brief is not registered').toBeDefined();
    expect(tool!.description ?? '').not.toBe('');
    expect(tool!.outputSchema).toBeDefined();
  });

  it('saves the brief, returns the design and keeps hasPets', async () => {
    const brief = { maintenance: 'medium', uses: ['herbs'], fragrance: false, wishes: 'More shade' };
    const r = await call({ design_id: ID, brief });
    expect(r.isError === undefined || r.isError === false, text(r)).toBe(true);
    expect(r.structuredContent?.brief).toEqual(brief);
    expect(r.structuredContent?.hasPets).toBe(true);
    const onDisk = JSON.parse(await stored());
    expect(onDisk.brief).toEqual(brief);
    expect(onDisk.hasPets).toBe(true);
  });

  it('accepts a real catalogue style id and lists the valid ids when one is unknown', async () => {
    const ok = await call({ design_id: ID, brief: { maintenance: 'low', styles: [{ styleId: 'coastal' }] } });
    expect(ok.isError, text(ok)).toBeFalsy();
    expect(ok.structuredContent?.brief?.styles).toEqual([{ styleId: 'coastal' }]);
    const bad = await call({ design_id: ID, brief: { maintenance: 'low', styles: [{ styleId: 'brutalist' }] } });
    expect(bad.isError).toBe(true);
    expect(text(bad)).toContain('tropical_resort');
  });

  it('leaves the stored design the same after a second identical call', async () => {
    const brief = { maintenance: 'low' };
    await call({ design_id: ID, brief });
    const afterFirst = await stored();
    const r = await call({ design_id: ID, brief });
    expect(r.isError).toBeFalsy();
    expect(await stored()).toBe(afterFirst);
  });

  it.each([
    ['a missing maintenance', { fragrance: true }, /maintenance/],
    ['a bad maintenance', { maintenance: 'extreme' }, /maintenance/],
    ['an unknown styleId', { maintenance: 'low', styles: [{ styleId: 'brutalist' }] }, /styleId/],
    ['an unknown area', { maintenance: 'low', styles: [{ area: 'moon_garden', styleId: 'x' }] }, /area|styleId/],
    ['wishes over 500 characters', { maintenance: 'low', wishes: 'a'.repeat(501) }, /wishes/],
    ['keepNotes over 500 characters', { maintenance: 'low', keepNotes: 'a'.repeat(501) }, /keepNotes/],
  ])('returns an invalid_brief Error_Result for %s and changes nothing', async (_label, brief, pattern) => {
    const before = await stored();
    const r = await call({ design_id: ID, brief });
    expect(r.isError).toBe(true);
    expect(r.structuredContent).toBeUndefined();
    expect(r._meta?.code).toBe('invalid_brief');
    expect(text(r)).toMatch(pattern);
    expect(await stored()).toBe(before);
  });

  it('returns design_not_found for an unknown design id', async () => {
    const r = await call({ design_id: MISSING_ID, brief: { maintenance: 'low' } });
    expect(r.isError).toBe(true);
    expect(r._meta?.code).toBe('design_not_found');
  });
});
