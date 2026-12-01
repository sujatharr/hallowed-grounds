/**
 * Tests for suggest_plants in batches (designer-efficiency task 4).
 *
 * Feature: designer-efficiency
 * **Validates: Requirements 3.1 to 3.8, 3.10, 3.12, 6.1**
 */
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import { loadStyleCatalogue } from './styles/loader.js';
import type { Design, Point } from './types.js';

const PLAIN_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a06';
const BRIEF_ID = '7f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a07';

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const lot = (id: string, extra: Record<string, unknown> = {}): Design =>
  ({
    id,
    name: 'Suggest lot',
    postcode: '4000',
    northAngle: 0,
    lotBoundary: box(0, 0, 12, 12),
    structures: [{ id: 'house', name: 'House', type: 'house', polygon: box(0, 9, 12, 12), height: 8 }],
    beds: [
      { id: 'bed-1', name: 'Herbs', polygon: box(1, 1, 5, 4), surface: 'mulch' },
      { id: 'bed-2', name: 'Shady', polygon: box(1, 7.5, 5, 8.9), surface: 'mulch' },
      { id: 'bed-3', name: 'Side', polygon: box(7, 1, 11, 4), surface: 'mulch' },
    ],
    plantPlacements: [],
    hasPets: false,
    ...extra,
  }) as unknown as Design;

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
  _meta?: Record<string, unknown>;
};

const styles = loadStyleCatalogue(fileURLToPath(new URL('./styles/styles.json', import.meta.url))).styles;

describe('suggest_plants batch form', () => {
  let dir: string;
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-suggest-batch-'));
    await writeFile(path.join(dir, `${PLAIN_ID}.json`), JSON.stringify(lot(PLAIN_ID), null, 2));
    await writeFile(
      path.join(dir, `${BRIEF_ID}.json`),
      JSON.stringify(lot(BRIEF_ID, { brief: { maintenance: 'low', fragrance: true, uses: ['herbs'] } }), null, 2),
    );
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

  afterAll(async () => {
    await closeAll();
    await rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  const call = (args: Record<string, unknown>) => client.callTool({ name: 'suggest_plants', arguments: args }) as Promise<Res>;
  const text = (r: Res) => r.content?.[0]?.text ?? '';
  const results = (r: Res) => r.structuredContent!.results as Array<Record<string, any>>;

  it('returns results per label, in request order, each equal to the single-form output', async () => {
    const footprints = [
      { label: 'Herbs', bed_id: 'bed-1' },
      { label: 'Shady', bed_id: 'bed-2' },
      { label: 'Free polygon', polygon: box(6, 5, 10, 8) },
    ];
    const r = await call({ design_id: PLAIN_ID, footprints });
    expect(r.isError, text(r)).toBeFalsy();
    expect(Object.keys(r.structuredContent!)).toEqual(['results']);
    const out = results(r);
    expect(out.map((e) => e.label)).toEqual(['Herbs', 'Shady', 'Free polygon']);
    for (const [i, fp] of footprints.entries()) {
      const { label, ...footprint } = fp;
      const single = await call({ design_id: PLAIN_ID, ...footprint });
      expect(single.isError, label).toBeFalsy();
      const { label: outLabel, ...rest } = out[i]!;
      expect(outLabel).toBe(label);
      expect(rest).toEqual(single.structuredContent);
    }
  });

  it('applies style_id, limit and filters to every entry like the single form', async () => {
    const shared = { style_id: styles[0]!.id, limit: 2, pet_safe: true };
    const r = await call({
      design_id: PLAIN_ID,
      footprints: [
        { label: 'a', bed_id: 'bed-1' },
        { label: 'b', bed_id: 'bed-3' },
      ],
      ...shared,
    });
    expect(r.isError, text(r)).toBeFalsy();
    for (const [i, bedId] of ['bed-1', 'bed-3'].entries()) {
      const single = await call({ design_id: PLAIN_ID, bed_id: bedId, ...shared });
      const { label: _label, ...rest } = results(r)[i]!;
      expect(rest).toEqual(single.structuredContent);
      expect(rest.suggestions.length).toBeLessThanOrEqual(2);
    }
  });

  it('uses the design brief for every entry', async () => {
    const r = await call({ design_id: BRIEF_ID, footprints: [{ label: 'a', bed_id: 'bed-1' }, { label: 'b', bed_id: 'bed-2' }] });
    expect(r.isError, text(r)).toBeFalsy();
    for (const [i, bedId] of ['bed-1', 'bed-2'].entries()) {
      const single = await call({ design_id: BRIEF_ID, bed_id: bedId });
      const { label: _label, ...rest } = results(r)[i]!;
      expect(rest).toEqual(single.structuredContent);
      expect(rest.footprint).toBeDefined();
    }
  });

  it('gives the same result for two entries that name the same bed', async () => {
    const r = await call({ design_id: PLAIN_ID, footprints: [{ label: 'a', bed_id: 'bed-1' }, { label: 'b', bed_id: 'bed-1' }] });
    const [a, b] = results(r);
    const { label: _a, ...ra } = a!;
    const { label: _b, ...rb } = b!;
    expect(ra).toEqual(rb);
  });

  it('accepts 1 and 10 entries', async () => {
    const one = await call({ design_id: PLAIN_ID, footprints: [{ label: 'x', bed_id: 'bed-1' }] });
    expect(one.isError, text(one)).toBeFalsy();
    const ten = await call({
      design_id: PLAIN_ID,
      footprints: Array.from({ length: 10 }, (_, i) => ({ label: `L${i}`, bed_id: 'bed-1' })),
      limit: 1,
    });
    expect(ten.isError, text(ten)).toBeFalsy();
    expect(results(ten).map((e) => e.label)).toEqual(Array.from({ length: 10 }, (_, i) => `L${i}`));
  });

  it('rejects 0 and 11 entries, naming footprints and the range', async () => {
    for (const footprints of [[], Array.from({ length: 11 }, (_, i) => ({ label: `L${i}`, bed_id: 'bed-1' }))]) {
      const r = await call({ design_id: PLAIN_ID, footprints });
      expect(r.isError).toBe(true);
      expect(text(r)).toBe('footprints must be a list of 1 to 10 entries.');
    }
    const notAList = await call({ design_id: PLAIN_ID, footprints: 'nope' });
    expect(notAList.isError).toBe(true);
    expect(text(notAList)).toContain('footprints');
  });

  it('names the entry of an invalid value', async () => {
    const cases: Array<[unknown[], string]> = [
      [[{ label: 'a', bed_id: 'bed-1' }, { label: 'b', bed_id: 'bed-2', polygon: box(1, 1, 2, 2) }], 'footprints[1]'],
      [[{ label: 'a' }], 'footprints[0]'],
      [[{ label: 'a', polygon: [[0, 0]] }], 'footprints[0]'],
      [[{ bed_id: 'bed-1' }], 'footprints[0].label'],
      [[{ label: '  ', bed_id: 'bed-1' }], 'footprints[0].label'],
      [[{ label: 'a', bed_id: 'bed-1' }, { label: 'a', bed_id: 'bed-2' }], 'footprints[1].label'],
      [[{ label: 'a', bed_id: 'bed-1' }, 5], 'footprints[1]'],
    ];
    for (const [footprints, field] of cases) {
      const r = await call({ design_id: PLAIN_ID, footprints });
      expect(r.isError, field).toBe(true);
      expect(text(r), field).toContain(field);
    }
  });

  it('rejects a mix of the batch form and a top-level bed_id or polygon, naming the field', async () => {
    for (const extra of [{ bed_id: 'bed-1' }, { polygon: box(1, 1, 3, 3) }]) {
      const r = await call({ design_id: PLAIN_ID, footprints: [{ label: 'a', bed_id: 'bed-1' }], ...extra });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain(Object.keys(extra)[0]!);
      expect(text(r)).toContain('footprints');
    }
  });

  it('fails the whole call when one entry names a bed that does not exist', async () => {
    const r = await call({
      design_id: PLAIN_ID,
      footprints: [
        { label: 'ok', bed_id: 'bed-1' },
        { label: 'missing', bed_id: 'no-such-bed' },
      ],
    });
    expect(r.isError).toBe(true);
    expect(r.structuredContent?.results).toBeUndefined();
    expect(text(r)).toContain('footprints[1]');
    expect(text(r)).toContain('Invalid bed_id: no bed with this id exists in the design. Bed ids: bed-1, bed-2, bed-3');
  });

  it('fails with the single-form message for an unknown style_id', async () => {
    const r = await call({ design_id: PLAIN_ID, footprints: [{ label: 'a', bed_id: 'bed-1' }], style_id: 'no-such-style' });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/Invalid style_id: no such style\. Valid style ids: /);
  });

  it('describes both forms and the 1 to 10 limit in the tool listing', async () => {
    const { tools } = await client.listTools();
    const tool = tools.find((t) => t.name === 'suggest_plants')!;
    expect(tool.description).toContain('footprints');
    expect(tool.description).toMatch(/1 to 10/);
    expect(Object.keys((tool.inputSchema as { properties: Record<string, unknown> }).properties)).toContain('footprints');
  });
});
