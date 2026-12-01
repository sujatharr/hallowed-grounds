/**
 * Preservation tests for the single form of suggest_plants (designer-efficiency task 1.2).
 * Written before the batch change; they must pass on the unchanged code and keep passing after it.
 * The expected values are computed from the library functions the handler is built on, with the
 * same inputs, so a change in the single-form output shows up as a difference.
 *
 * Feature: designer-efficiency
 * **Validates: Requirements 3.11, 6.1, 6.2**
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
import { suggestPlants, suggestPlantsForFootprint } from './suggestPlants.js';
import { compassToPage } from './sun/pageDirection.js';
import { locationForPostcode } from './sun/location.js';
import { bedSunHours } from './sun/sunHours.js';
import { defaultAnalysisDates } from './sun/sunPosition.js';
import type { Design, Point } from './types.js';

const PLAIN_ID = '3f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a03';
const BRIEF_ID = '4f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a04';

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

const catalogue = loadCatalogue();
const styles = loadStyleCatalogue(fileURLToPath(new URL('./styles/styles.json', import.meta.url))).styles;
const YEAR = new Date().getFullYear();
const json = (v: unknown): unknown => JSON.parse(JSON.stringify(v));
/** designer-fit 3.4: footprint answers gain fitCount and fitNote (additive); drop them before the legacy comparison. */
const withoutFit = (out: Record<string, any>): Record<string, any> => {
  const { fitCount: _fitCount, fitNote: _fitNote, ...rest } = out;
  return rest;
};

/** The output the handler gave before the batch change, built from the same library calls. */
function legacy(
  design: Design,
  args: { bedId?: string; polygon?: Point[]; styleId?: string; limit?: number; filters?: Record<string, unknown> },
): unknown {
  const filters = args.filters ?? {};
  const bed = args.bedId === undefined ? undefined : design.beds.find((b) => b.id === args.bedId);
  const footprint = bed ? bed.polygon : (args.polygon as Point[]);
  const [summerDate, , winterDate] = defaultAnalysisDates(YEAR);
  const summerHours = bedSunHours(footprint, bed?.enclosureId, design, summerDate!);
  const winterHours = bedSunHours(footprint, bed?.enclosureId, design, winterDate!);
  const location = locationForPostcode(design.postcode);
  const style = args.styleId === undefined ? undefined : styles.find((s) => s.id === args.styleId);
  if (bed && args.styleId === undefined && args.limit === undefined && design.brief === undefined) {
    return json({
      suggestions: suggestPlants(bed, summerHours, winterHours, catalogue, filters),
      bed: { id: bed.id, name: bed.name, summerHours, winterHours },
      location,
    });
  }
  const southRad = (compassToPage(180, design.northAngle) * Math.PI) / 180;
  const suggestions = suggestPlantsForFootprint({ polygon: footprint, summerHours, winterHours }, catalogue, {
    ...filters,
    southVector: [Math.sin(southRad), Math.cos(southRad)] as Point,
    ...(design.brief ? { brief: design.brief } : {}),
    ...(style ? { style } : {}),
    hasPets: design.hasPets,
    ...(args.limit !== undefined ? { limit: args.limit } : {}),
  });
  return json({
    suggestions,
    ...(bed ? { bed: { id: bed.id, name: bed.name, summerHours, winterHours } } : {}),
    footprint: { summerHours, winterHours },
    location,
  });
}

describe('suggest_plants single form is unchanged', () => {
  let dir: string;
  let client: Client;
  let closeAll: () => Promise<void>;

  beforeAll(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), 'hg-suggest-pres-'));
    await writeFile(path.join(dir, `${PLAIN_ID}.json`), JSON.stringify(lot(PLAIN_ID), null, 2));
    await writeFile(
      path.join(dir, `${BRIEF_ID}.json`),
      JSON.stringify(lot(BRIEF_ID, { brief: { maintenance: 'low', fragrance: true, uses: ['herbs'] } }), null, 2),
    );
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
  });

  afterAll(async () => {
    await closeAll();
    await rm(dir, { recursive: true, force: true });
  });

  const call = (args: Record<string, unknown>) => client.callTool({ name: 'suggest_plants', arguments: args }) as Promise<Res>;

  it('bed-only call with no style, limit or brief keeps the legacy shape', async () => {
    const r = await call({ design_id: PLAIN_ID, bed_id: 'bed-1' });
    expect(r.isError).toBeFalsy();
    const out = r.structuredContent!;
    expect(Object.keys(out).sort()).toEqual(['bed', 'location', 'suggestions']);
    expect(out.suggestions.length).toBeGreaterThan(0);
    expect(out.suggestions.length).toBeLessThanOrEqual(10);
    expect(out.suggestions[0].reasons).toBeUndefined();
    expect(out.suggestions[0].recommendedCount).toBeUndefined();
    expect(out).toEqual(legacy(lot(PLAIN_ID), { bedId: 'bed-1' }));
  });

  it('bed-only call with pet_safe keeps the legacy shape and filters', async () => {
    const r = await call({ design_id: PLAIN_ID, bed_id: 'bed-1', pet_safe: true });
    expect(r.isError).toBeFalsy();
    expect(r.structuredContent).toEqual(legacy(lot(PLAIN_ID), { bedId: 'bed-1', filters: { petSafe: true } }));
  });

  it('bed with a limit gives the footprint shape with reasons and recommendedCount', async () => {
    const r = await call({ design_id: PLAIN_ID, bed_id: 'bed-1', limit: 3 });
    expect(r.isError).toBeFalsy();
    const out = r.structuredContent!;
    expect(Object.keys(out).sort()).toEqual(['bed', 'fitCount', 'fitNote', 'footprint', 'location', 'suggestions']);
    expect(out.suggestions.length).toBeLessThanOrEqual(3);
    for (const s of out.suggestions) {
      expect(s.reasons).toContain('sun_fit');
      expect(typeof s.recommendedCount).toBe('number');
    }
    expect(withoutFit(out)).toEqual(legacy(lot(PLAIN_ID), { bedId: 'bed-1', limit: 3 }));
  });

  it('polygon call gives the footprint shape without a bed', async () => {
    const polygon = box(6, 1, 10, 5);
    const r = await call({ design_id: PLAIN_ID, polygon });
    expect(r.isError).toBeFalsy();
    const out = r.structuredContent!;
    expect(Object.keys(out).sort()).toEqual(['fitCount', 'fitNote', 'footprint', 'location', 'suggestions']);
    expect(withoutFit(out)).toEqual(legacy(lot(PLAIN_ID), { polygon }));
  });

  it('style_id call raises matching plants and matches the library output', async () => {
    const styleId = styles[0]!.id;
    const r = await call({ design_id: PLAIN_ID, bed_id: 'bed-2', style_id: styleId, limit: 5 });
    expect(r.isError).toBeFalsy();
    expect(withoutFit(r.structuredContent!)).toEqual(legacy(lot(PLAIN_ID), { bedId: 'bed-2', styleId, limit: 5 }));
  });

  it('a design with a brief gives the footprint shape for a bed-only call', async () => {
    const r = await call({ design_id: BRIEF_ID, bed_id: 'bed-1' });
    expect(r.isError).toBeFalsy();
    const out = r.structuredContent!;
    expect(Object.keys(out).sort()).toEqual(['bed', 'fitCount', 'fitNote', 'footprint', 'location', 'suggestions']);
    expect(withoutFit(out)).toEqual(legacy(lot(BRIEF_ID, { brief: { maintenance: 'low', fragrance: true, uses: ['herbs'] } }), { bedId: 'bed-1' }));
  });

  it('keeps the existing error messages', async () => {
    const unknownBed = await call({ design_id: PLAIN_ID, bed_id: 'nope' });
    expect(unknownBed.isError).toBe(true);
    expect(unknownBed.content![0]!.text).toBe('Invalid bed_id: no bed with this id exists in the design. Bed ids: bed-1, bed-2');

    const unknownStyle = await call({ design_id: PLAIN_ID, bed_id: 'bed-1', style_id: 'no-such-style' });
    expect(unknownStyle.isError).toBe(true);
    expect(unknownStyle.content![0]!.text).toMatch(/^Invalid style_id: no such style\. Valid style ids: /);

    const neither = await call({ design_id: PLAIN_ID });
    expect(neither.isError).toBe(true);
  });
});
