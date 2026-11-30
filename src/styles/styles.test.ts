// Task 8.1 (designer): failing-first tests for the Style_Catalogue.
// Expected to fail until task 8.2 adds src/styles/schema.ts and src/styles/loader.ts,
// and until task 8.3 registers list_styles.
// Assumed API (task 8.2):
//   StyleSchema (zod) exported from ./schema.js, validating one Style object.
//   loadStyleCatalogue(path) from ./loader.js returns { styles, errors }, each error
//   { index, id?, field, message }, where `message` contains the file path.
//   Duplicate ids are detected by the loader (they need the whole array), not by StyleSchema.
// Requirements: 3.1 to 3.8, 4.7, 9.4, 9.5.
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from '../plants/jsonPlantCatalogue.js';
import { TAGS } from '../plants/types.js';
import { createServer } from '../server.js';
import { DesignStore } from '../store.js';
import { loadStyleCatalogue } from './loader.js';
import { StyleSchema } from './schema.js';

const STYLES_PATH = fileURLToPath(new URL('./styles.json', import.meta.url));
const SIX_IDS = ['tropical_resort', 'coastal', 'mediterranean_herb', 'japanese_calm', 'cottage', 'modern_native'];
const STYLE_KEYS = [
  'id',
  'name',
  'oneLiner',
  'suits',
  'structures',
  'pathMaterial',
  'edging',
  'lawnShare',
  'bedStyle',
  'preferredTags',
  'avoidTags',
  'palette',
];

const validStyle = (id = 'test_style'): Record<string, unknown> => ({
  id,
  name: 'Test style',
  oneLiner: 'A style for tests.',
  suits: ['sunny'],
  structures: ['patio'],
  pathMaterial: 'pavers',
  edging: 'steel',
  lawnShare: 'small',
  bedStyle: 'mixed',
  preferredTags: ['fragrant'],
  avoidTags: ['flowering'],
  palette: ['green'],
});

const rawStyles = async (): Promise<Record<string, any>[]> => JSON.parse(await readFile(STYLES_PATH, 'utf8'));

describe('the real styles.json', () => {
  it('loads with exactly the six ids and no errors', async () => {
    const r = loadStyleCatalogue(STYLES_PATH);
    expect(r.errors).toEqual([]);
    expect(r.styles.map((s) => s.id).sort()).toEqual([...SIX_IDS].sort());
  });

  it('has only the Style_Schema fields and no plant-id-shaped field', async () => {
    for (const s of await rawStyles()) {
      expect(Object.keys(s).sort()).toEqual([...STYLE_KEYS].sort());
      for (const key of Object.keys(s)) expect(key).not.toMatch(/plant/i);
      for (const tag of [...s.preferredTags, ...s.avoidTags]) expect(typeof tag).toBe('string');
    }
  });

  it('uses only Tags from TAGS in preferredTags and avoidTags', async () => {
    for (const s of await rawStyles()) {
      for (const tag of [...s.preferredTags, ...s.avoidTags]) {
        expect(TAGS as readonly string[], `${s.id}: ${tag}`).toContain(tag);
      }
    }
  });

  it('passes StyleSchema entry by entry', async () => {
    for (const s of await rawStyles()) {
      const r = StyleSchema.safeParse(s);
      expect(r.success, s.id).toBe(true);
    }
  });
});

describe('StyleSchema', () => {
  it('accepts a valid Style', () => {
    expect(StyleSchema.safeParse(validStyle()).success).toBe(true);
  });

  it.each(STYLE_KEYS)('rejects a Style with %s missing', (key) => {
    const s = validStyle();
    delete s[key];
    expect(StyleSchema.safeParse(s).success).toBe(false);
  });

  it.each(['id', 'name', 'oneLiner'])('rejects an empty %s', (key) => {
    expect(StyleSchema.safeParse({ ...validStyle(), [key]: '' }).success).toBe(false);
  });

  it.each([
    ['suits', ['sunny', 'windy']],
    ['structures', ['pergola']],
    ['pathMaterial', 'marble'],
    ['edging', 'plastic'],
    ['lawnShare', 'huge'],
    ['bedStyle', 'random'],
  ])('rejects an unknown %s value', (key, value) => {
    expect(StyleSchema.safeParse({ ...validStyle(), [key]: value }).success).toBe(false);
  });

  it.each(['preferredTags', 'avoidTags'])('rejects an unknown Tag in %s', (key) => {
    expect(StyleSchema.safeParse({ ...validStyle(), [key]: ['fragrant', 'not_a_real_tag'] }).success).toBe(false);
  });

  it('rejects rodent_deterring as a Tag', () => {
    expect(StyleSchema.safeParse({ ...validStyle(), preferredTags: ['rodent_deterring'] }).success).toBe(false);
  });
});

describe('loadStyleCatalogue', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-styles-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const write = async (content: unknown): Promise<string> => {
    const file = path.join(dir, 'styles.json');
    await writeFile(file, JSON.stringify(content, null, 2), 'utf8');
    return file;
  };

  it('loads a valid file with no errors, in file order', async () => {
    const file = await write([validStyle('a'), validStyle('b')]);
    const r = loadStyleCatalogue(file);
    expect(r.errors).toEqual([]);
    expect(r.styles.map((s) => s.id)).toEqual(['a', 'b']);
  });

  it('excludes only the failing Style, names its id, field and the file path, and loads the rest', async () => {
    const bad = validStyle('bad');
    bad.lawnShare = 'huge';
    const file = await write([validStyle('a'), bad, validStyle('c')]);
    const r = loadStyleCatalogue(file);
    expect(r.styles.map((s) => s.id)).toEqual(['a', 'c']);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].index).toBe(1);
    expect(r.errors[0].id).toBe('bad');
    expect(r.errors[0].field).toContain('lawnShare');
    expect(r.errors[0].message).toContain(file);
  });

  it('reports the array index when the id is missing', async () => {
    const noId = validStyle();
    delete noId.id;
    const file = await write([validStyle('a'), noId]);
    const r = loadStyleCatalogue(file);
    expect(r.styles.map((s) => s.id)).toEqual(['a']);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].index).toBe(1);
    expect(r.errors[0].id).toBeUndefined();
    expect(r.errors[0].field).toContain('id');
    expect(r.errors[0].message).toContain(file);
  });

  it('reports an unknown Tag with the failing field name', async () => {
    const bad = validStyle('bad');
    bad.avoidTags = ['nope'];
    const r = loadStyleCatalogue(await write([bad, validStyle('ok')]));
    expect(r.styles.map((s) => s.id)).toEqual(['ok']);
    expect(r.errors[0].field).toContain('avoidTags');
  });

  it('reports a duplicate id, keeping the first and excluding the later one', async () => {
    const file = await write([validStyle('dup'), validStyle('other'), validStyle('dup')]);
    const r = loadStyleCatalogue(file);
    expect(r.styles.map((s) => s.id)).toEqual(['dup', 'other']);
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0].index).toBe(2);
    expect(r.errors[0].id).toBe('dup');
    expect(r.errors[0].field).toContain('id');
  });

  it('never throws and never writes to the file', async () => {
    const bad = validStyle('bad');
    bad.suits = 'sunny';
    const file = await write([bad]);
    const before = await readFile(file, 'utf8');
    expect(() => loadStyleCatalogue(file)).not.toThrow();
    expect(await readFile(file, 'utf8')).toBe(before);
  });
});

// ---------------------------------------------------------------------------------------------
// list_styles tool, through the real SDK client over an in-memory transport.

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
};

describe('list_styles tool', () => {
  let dir: string;
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-list-styles-'));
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

  it('is listed with a description, an output schema, no required input, and a read-only hint', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'list_styles');
    expect(tool, 'list_styles is not registered').toBeDefined();
    expect(tool!.description ?? '').not.toBe('');
    expect(tool!.outputSchema).toBeDefined();
    expect(tool!.annotations?.readOnlyHint).toBe(true);
    const required = (tool!.inputSchema as { required?: string[] }).required ?? [];
    expect(required).toEqual([]);
  });

  it('returns every loaded Style', async () => {
    const r = (await client.callTool({ name: 'list_styles', arguments: {} })) as Res;
    expect(r.isError).toBeFalsy();
    const expected = loadStyleCatalogue(STYLES_PATH).styles;
    expect(r.structuredContent).toEqual({ styles: expected });
    expect((r.structuredContent!.styles as { id: string }[]).map((s) => s.id).sort()).toEqual([...SIX_IDS].sort());
    expect(JSON.parse(r.content![0].text!)).toEqual(r.structuredContent);
  });
});
