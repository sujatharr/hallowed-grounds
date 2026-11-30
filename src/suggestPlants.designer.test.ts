// Task 11.1 (designer): failing-first tests for the extended suggest_plants tool.
// Expected to fail until task 11.2 adds the `polygon`, `style_id` and `limit` inputs, the Brief,
// Style and pet logic, and `reasons` on every suggestion.
//
// Bed-only behaviour with no Brief is covered by the goldens (src/golden.designer.preservation.test.ts),
// which run against the original 37-plant subset of the catalogue; nothing here compares to the goldens.
//
// Requirements: 4.8 to 4.14.
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { sunFit } from './plants/sunBand.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
};

const rect = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const catalogue = loadCatalogue();
const allPlants = catalogue.searchPlants({});
const byId = new Map(allPlants.map((p) => [p.id, p]));

const OPEN = rect(1, 1, 7, 7); // open, sunny footprint
const SHADED = rect(6, 7, 12, 9.5); // south of a tall shed, so shaded

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;
let petsId: string;
let noPetsId: string;
let openBedId: string;
let shadeBedId: string;

const text = (r: Res) => (r.content ?? []).map((c) => c.text ?? '').join('');
const call = (name: string, args: Record<string, unknown>) =>
  client.callTool({ name, arguments: args }) as Promise<Res>;

async function ok(name: string, args: Record<string, unknown>): Promise<Res> {
  const r = await call(name, args);
  expect(r.isError, `${name}: ${text(r)}`).toBeFalsy();
  return r;
}

async function makeDesign(hasPets: boolean): Promise<{ id: string; openBed: string; shadeBed: string }> {
  const created = await ok('create_design', {
    name: hasPets ? 'Pets' : 'No pets',
    postcode: '4000',
    lot_boundary: rect(0, 0, 20, 20),
    has_pets: hasPets,
  });
  const id: string = created.structuredContent!.id;
  await ok('add_structure', { design_id: id, name: 'Tall shed', type: 'shed', polygon: rect(5, 10, 14, 12), height: 6 });
  await ok('add_bed', { design_id: id, name: 'Open bed', polygon: OPEN, surface: 'mulch' });
  await ok('add_bed', { design_id: id, name: 'Shaded bed', polygon: SHADED, surface: 'mulch' });
  const got = await ok('get_design', { design_id: id });
  const beds = got.structuredContent!.beds as Array<{ id: string; name: string }>;
  return {
    id,
    openBed: beds.find((b) => b.name === 'Open bed')!.id,
    shadeBed: beds.find((b) => b.name === 'Shaded bed')!.id,
  };
}

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-suggest-designer-'));
  const store = new DesignStore(dir);
  await store.init();
  const server = createServer(store, catalogue);
  const [ct, st] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([server.connect(st), client.connect(ct)]);
  closeAll = async () => {
    await client.close();
    await server.close();
  };
  const a = await makeDesign(true);
  petsId = a.id;
  const b = await makeDesign(false);
  noPetsId = b.id;
  openBedId = b.openBed;
  shadeBedId = b.shadeBed;
});

afterEach(async () => {
  await closeAll();
  await rm(dir, { recursive: true, force: true });
});

const suggestionsOf = (r: Res): any[] => (r.structuredContent?.suggestions ?? []) as any[];
const idsOf = (r: Res): string[] => suggestionsOf(r).map((s) => s.id);

describe('suggest_plants tool (designer)', () => {
  it('is listed with a description and an output schema, and is read-only', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'suggest_plants');
    expect(tool).toBeDefined();
    expect(tool!.description ?? '').not.toBe('');
    expect(tool!.outputSchema).toBeDefined();
    expect(tool!.annotations?.readOnlyHint).toBe(true);
    const props = Object.keys(tool!.inputSchema.properties ?? {});
    for (const name of ['bed_id', 'polygon', 'style_id', 'limit']) expect(props).toContain(name);
  });

  describe('footprint: exactly one of bed_id or polygon', () => {
    it('rejects a call with neither, saying exactly one is required', async () => {
      const r = await call('suggest_plants', { design_id: noPetsId });
      expect(r.isError).toBe(true);
      expect(text(r)).toMatch(/exactly one/i);
    });

    it('rejects a call with both, saying exactly one is required', async () => {
      const r = await call('suggest_plants', { design_id: noPetsId, bed_id: openBedId, polygon: OPEN });
      expect(r.isError).toBe(true);
      expect(text(r)).toMatch(/exactly one/i);
    });

    it('accepts a polygon and returns suggestions each carrying reasons', async () => {
      const r = await ok('suggest_plants', { design_id: noPetsId, polygon: OPEN });
      const list = suggestionsOf(r);
      expect(list.length).toBeGreaterThan(0);
      for (const s of list) {
        expect(Array.isArray(s.reasons), `reasons missing on ${s.id}`).toBe(true);
        expect(s.reasons).toContain('sun_fit');
      }
    });

    it('ranks a polygon equal to a bed outline exactly as that bed', async () => {
      for (const [bedId, poly] of [
        [openBedId, OPEN],
        [shadeBedId, SHADED],
      ] as const) {
        const viaBed = await ok('suggest_plants', { design_id: noPetsId, bed_id: bedId });
        const viaPoly = await ok('suggest_plants', { design_id: noPetsId, polygon: poly });
        expect(idsOf(viaPoly)).toEqual(idsOf(viaBed));
      }
    });

    it('rejects a polygon with fewer than 3 points naming the field', async () => {
      const r = await call('suggest_plants', { design_id: noPetsId, polygon: [[0, 0], [1, 1]] });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain('polygon');
    });
  });

  describe('limit and style_id inputs', () => {
    it('limit returns at most that many suggestions, as a prefix of the longer list', async () => {
      const full = await ok('suggest_plants', { design_id: noPetsId, polygon: OPEN });
      const three = await ok('suggest_plants', { design_id: noPetsId, polygon: OPEN, limit: 3 });
      expect(suggestionsOf(three).length).toBeLessThanOrEqual(3);
      expect(idsOf(three)).toEqual(idsOf(full).slice(0, 3));
    });

    it('rejects a bad limit naming the field', async () => {
      for (const bad of [0, -1, 1.5, 'x']) {
        const r = await call('suggest_plants', { design_id: noPetsId, polygon: OPEN, limit: bad });
        expect(r.isError, `limit ${String(bad)}`).toBe(true);
        expect(text(r)).toContain('limit');
      }
    });

    it('rejects an unknown style_id naming the field', async () => {
      const r = await call('suggest_plants', { design_id: noPetsId, polygon: OPEN, style_id: 'no_such_style' });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain('style_id');
    });
  });

  describe('ranking from the Brief and the Style', () => {
    it('marks plants carrying a preferred Style tag with style_match and ranks them no lower', async () => {
      const plain = await ok('suggest_plants', { design_id: noPetsId, polygon: OPEN });
      const styled = await ok('suggest_plants', { design_id: noPetsId, polygon: OPEN, style_id: 'cottage' });
      const list = suggestionsOf(styled);
      expect(list.length).toBeGreaterThan(0);
      const carries = (id: string) => byId.get(id)!.tags.includes('style_cottage');
      for (const s of list) {
        expect(s.reasons.includes('style_match'), `style_match on ${s.id}`).toBe(
          byId.get(s.id)!.tags.some((t) => ['style_cottage', 'fragrant', 'flowering'].includes(t)),
        );
      }
      expect(list.some((s) => carries(s.id))).toBe(true);
      // Boosts never lower a plant's rank relative to a plant without the tag.
      const before = idsOf(plain);
      const after = idsOf(styled);
      for (const p of after.filter(carries)) {
        for (const q of after.filter((x) => !carries(x))) {
          if (before.includes(p) && before.includes(q) && before.indexOf(p) < before.indexOf(q)) {
            expect(after.indexOf(p), `${p} should stay above ${q}`).toBeLessThan(after.indexOf(q));
          }
        }
      }
    });

    it('with maintenance low, low_maintenance plants carry that reason and never rank lower', async () => {
      const plain = await ok('suggest_plants', { design_id: noPetsId, polygon: OPEN });
      await ok('set_brief', { design_id: noPetsId, brief: { maintenance: 'low' } });
      const low = await ok('suggest_plants', { design_id: noPetsId, polygon: OPEN });
      const after = idsOf(low);
      const before = idsOf(plain);
      const isLow = (id: string) => byId.get(id)!.tags.includes('low_maintenance');
      expect(after.some(isLow)).toBe(true);
      for (const s of suggestionsOf(low)) {
        expect(s.reasons.includes('low_maintenance'), `reason on ${s.id}`).toBe(isLow(s.id));
      }
      for (const p of after.filter(isLow)) {
        for (const q of after.filter((x) => !isLow(x))) {
          if (before.includes(p) && before.includes(q) && before.indexOf(p) < before.indexOf(q)) {
            expect(after.indexOf(p), `${p} should stay above ${q}`).toBeLessThan(after.indexOf(q));
          }
        }
      }
    });

    it('with fragrance wanted, fragrant plants carry the fragrant reason', async () => {
      await ok('set_brief', { design_id: noPetsId, brief: { maintenance: 'medium', fragrance: true } });
      const r = await ok('suggest_plants', { design_id: noPetsId, polygon: OPEN });
      const list = suggestionsOf(r);
      expect(list.some((s) => byId.get(s.id)!.tags.includes('fragrant'))).toBe(true);
      for (const s of list) {
        const t = byId.get(s.id)!.tags;
        if (t.includes('fragrant')) expect(s.reasons, s.id).toContain('fragrant');
      }
    });
  });

  describe('pets', () => {
    it('returns no toxic plant for a polygon or a bed when the design has pets', async () => {
      const viaPoly = await ok('suggest_plants', { design_id: petsId, polygon: OPEN });
      expect(suggestionsOf(viaPoly).length).toBeGreaterThan(0);
      for (const s of suggestionsOf(viaPoly)) expect(byId.get(s.id)!.toxicToPets.status, s.id).not.toBe('toxic');

      const got = await ok('get_design', { design_id: petsId });
      for (const b of got.structuredContent!.beds as Array<{ id: string }>) {
        // A bed call that passes `limit` goes through the new path (requirement 4.10).
        const viaBed = await ok('suggest_plants', { design_id: petsId, bed_id: b.id, limit: 50 });
        for (const s of suggestionsOf(viaBed)) expect(byId.get(s.id)!.toxicToPets.status, s.id).not.toBe('toxic');
        // So does a bed call that passes `style_id`.
        const viaStyle = await ok('suggest_plants', { design_id: petsId, bed_id: b.id, style_id: 'cottage' });
        for (const s of suggestionsOf(viaStyle)) expect(byId.get(s.id)!.toxicToPets.status, s.id).not.toBe('toxic');
      }
    });

    it('a bed-only call (no Brief, style_id or limit) on a design with pets keeps the old output (requirement 4.15)', async () => {
      const got = await ok('get_design', { design_id: petsId });
      const beds = got.structuredContent!.beds as Array<{ id: string }>;
      expect(beds.length).toBeGreaterThan(0);
      let sawToxic = false;
      for (const b of beds) {
        const r = await ok('suggest_plants', { design_id: petsId, bed_id: b.id });
        const list = suggestionsOf(r);
        for (const s of list) {
          expect('reasons' in (s as object), s.id).toBe(false);
          if (byId.get(s.id)!.toxicToPets.status === 'toxic') sawToxic = true;
        }
      }
      expect(sawToxic).toBe(true);
    });
  });

  describe('scorch and sulk', () => {
    it('never returns a plant whose sun need does not fit the footprint hours', async () => {
      for (const bedId of [openBedId, shadeBedId]) {
        const r = await ok('suggest_plants', { design_id: noPetsId, bed_id: bedId });
        const { summerHours, winterHours } = r.structuredContent!.bed as { summerHours: number; winterHours: number };
        for (const s of suggestionsOf(r)) {
          expect(sunFit(byId.get(s.id)!.sun, summerHours, winterHours), s.id).not.toBe('none');
        }
      }
    });
  });
});
