import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { checkDesign } from './checkDesign.js';
import { checkDesignOutput } from './outputSchemas.js';
import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

// Requirements 8.1, 8.6, 8.7: check_design output carries winterShadows and keeps every existing field.

const SEED_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const SHED_ID = '9c1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a44';
const BED_ID = 'ad1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a55';

const square = (x: number, y: number, s: number) => [
  [x, y],
  [x + s, y],
  [x + s, y + s],
  [x, y + s],
];

const seed: Design = {
  id: SEED_ID,
  name: 'Seed',
  postcode: '4000',
  northAngle: 0,
  lotBoundary: square(0, 0, 20) as Design['lotBoundary'],
  structures: [{ id: SHED_ID, name: 'Shed', type: 'shed', polygon: square(10, 10, 4) as Design['lotBoundary'] }],
  beds: [{ id: BED_ID, name: 'Bed', polygon: square(1, 1, 2) as Design['lotBoundary'], surface: 'mulch' }],
  plantPlacements: [],
};

const catalogue = loadCatalogue();
let dir: string;
let client: Client;
let closeAll: () => Promise<void>;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-winter-'));
  await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(seed, null, 2));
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

afterEach(async () => {
  await closeAll();
  await rm(dir, { recursive: true, force: true });
});

describe('check_design winterShadows', () => {
  it('returns winterShadows alongside every existing field', async () => {
    const r = (await client.callTool({ name: 'check_design', arguments: { design_id: SEED_ID } })) as {
      isError?: boolean;
      structuredContent?: Record<string, unknown>;
    };
    expect(r.isError).toBeFalsy();
    const body = r.structuredContent!;
    for (const key of ['beds', 'warnings', 'unknownPlantIds', 'plants', 'location', 'winterShadows']) {
      expect(body).toHaveProperty(key);
    }
    const shadows = body.winterShadows as Array<{ structureId: string; polygon: number[][] }>;
    expect(shadows.map((s) => s.structureId)).toEqual([SHED_ID]);
    expect(shadows[0]!.polygon.length).toBeGreaterThan(0);
  });

  it('matches checkDesign for the stored design', async () => {
    const r = (await client.callTool({ name: 'check_design', arguments: { design_id: SEED_ID } })) as {
      structuredContent?: { winterShadows: unknown };
    };
    const expected = checkDesign(seed, catalogue, new Date().getFullYear()).winterShadows;
    expect(r.structuredContent!.winterShadows).toEqual(expected);
  });
});

describe('checkDesignOutput schema', () => {
  const schema = z.object(checkDesignOutput);
  const base = {
    beds: [],
    warnings: [],
    unknownPlantIds: [],
    plants: {},
    location: { lat: -27.5, lon: 153, fallback: false },
    // Required since landscape-elements (Requirements 12.1, 9.9).
    siteWarnings: [],
    keptItems: [],
  };

  it('accepts winterShadows entries, including an empty polygon', () => {
    const ok = schema.safeParse({
      ...base,
      winterShadows: [
        { structureId: 's1', polygon: [[0, 0], [1, 0], [1, 1]] },
        { structureId: 's2', polygon: [] },
      ],
    });
    expect(ok.success).toBe(true);
  });

  it('requires winterShadows and rejects malformed entries', () => {
    expect(schema.safeParse(base).success).toBe(false);
    expect(schema.safeParse({ ...base, winterShadows: [{ structureId: 's1', polygon: [[0]] }] }).success).toBe(false);
  });
});
