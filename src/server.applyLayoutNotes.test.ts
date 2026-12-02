/**
 * final-touches task 7: the apply_layout tool result carries `notes` for an under-planted bed.
 * The client calls listTools first, so it validates structuredContent against the tool's outputSchema
 * (the MCP SDK only does that after listTools has run).
 * - `notes` is allowed by the schema and arrives as a list of strings, and is never saved with the design
 * - a well-planted layout has no `notes` key anywhere in the result
 * - an error result carries no structuredContent
 *
 * Feature: final-touches
 * **Validates: Requirements 6.1, 6.6, 6.7, 6.8, 6.9, 7.14, 7.15, 7.16**
 */
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { recommendedCount } from './plantFit.js';
import { createServer } from './server.js';
import { compassToPage } from './sun/pageDirection.js';
import { DesignStore } from './store.js';
import type { Point } from './types.js';

type Res = {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: Record<string, any>;
};

const box = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];

const catalogue = loadCatalogue();
const BED: Point[] = box(8, 15, 11, 16.5);
const southVector = (): Point => {
  const rad = (compassToPage(180, 0) * Math.PI) / 180;
  return [Math.sin(rad), Math.cos(rad)];
};
/** A plant that fits at least 7 times in the bed, so 3 of it is sparse. */
const SPARSE_PLANT = catalogue
  .searchPlants({})
  .map((p) => ({ id: p.id, rec: recommendedCount(BED, p.matureSpread, southVector()) }))
  .find((p) => p.rec >= 7)!;

let dir: string;
let client: Client;
let closeAll: () => Promise<void>;
let draftId: string;

const text = (res: Res): string => (res.content ?? []).map((c) => c.text ?? '').join('\n');

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-notes-'));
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
  // Without listTools the SDK client does not validate structuredContent, so a bad schema would pass silently.
  await client.listTools();

  const created = (await client.callTool({
    name: 'create_design',
    arguments: { name: 'Notes yard', postcode: '4000', lot_boundary: box(0, 0, 20, 20) },
  })) as Res;
  const draft = (await client.callTool({
    name: 'create_draft',
    arguments: { design_id: created.structuredContent!.id, name: 'Notes draft' },
  })) as Res;
  draftId = draft.structuredContent!.id as string;
});

afterEach(async () => {
  await closeAll();
  await rm(dir, { recursive: true, force: true });
});

const applyLayout = async (layout: unknown): Promise<Res> =>
  (await client.callTool({ name: 'apply_layout', arguments: { design_id: draftId, layout } })) as Res;

describe('apply_layout result and notes', () => {
  it('returns notes as a list of strings for an under-planted bed, and the client accepts it', async () => {
    const res = await applyLayout({
      beds: [{ name: 'Herb bed', polygon: BED, plants: [{ plantId: SPARSE_PLANT.id, count: 3, userRequested: true }] }],
    });
    expect(res.isError, text(res)).toBeFalsy();
    const notes = res.structuredContent!.notes as unknown;
    expect(Array.isArray(notes)).toBe(true);
    expect(notes as string[]).toHaveLength(1);
    expect((notes as string[])[0]).toContain('"Herb bed" is about');
    expect(text(res)).toContain('"notes"');
  });

  it('does not save the notes with the design', async () => {
    await applyLayout({
      beds: [{ name: 'Herb bed', polygon: BED, plants: [{ plantId: SPARSE_PLANT.id, count: 3, userRequested: true }] }],
    });
    const got = (await client.callTool({ name: 'get_design', arguments: { design_id: draftId } })) as Res;
    expect(got.structuredContent).toBeDefined();
    expect('notes' in got.structuredContent!).toBe(false);
    for (const f of await readdir(dir)) {
      if (!f.endsWith('.json')) continue;
      expect(await readFile(path.join(dir, f), 'utf8')).not.toContain('"notes"');
    }
  });

  it('has no notes key anywhere in the result for a bed planted to the recommended count', async () => {
    const res = await applyLayout({
      beds: [
        { name: 'Herb bed', polygon: BED, plants: [{ plantId: SPARSE_PLANT.id, count: SPARSE_PLANT.rec, userRequested: true }] },
      ],
    });
    expect(res.isError, text(res)).toBeFalsy();
    expect('notes' in res.structuredContent!).toBe(false);
    expect(text(res)).not.toContain('"notes"');
  });

  it('carries no structuredContent on an error result', async () => {
    const outside = await applyLayout({ beds: [{ name: 'Outside bed', polygon: box(30, 30, 33, 31.5) }] });
    expect(outside.isError).toBe(true);
    expect(outside.structuredContent).toBeUndefined();

    const unknownPlant = await applyLayout({
      beds: [{ name: 'Herb bed', polygon: BED, plants: [{ plantId: 'no_such_plant', count: 3 }] }],
    });
    expect(unknownPlant.isError).toBe(true);
    expect(unknownPlant.structuredContent).toBeUndefined();
  });
});
