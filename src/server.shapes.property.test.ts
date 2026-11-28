import { loadCatalogue } from './plants/jsonPlantCatalogue.js';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import fc from 'fast-check';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from './server.js';
import { DesignStore } from './store.js';
import type { Design } from './types.js';

const SEED_ID = '6f1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a11';
const CORRUPT_ID = '7a1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a22';
const MISSING_ID = '8b1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a33';
const STRUCTURE_ID = '9c1c0b0e-3f0a-4a3e-9c0e-2c5f1b2f8a44';

const seed: Design = {
  id: SEED_ID,
  name: 'Seed',
  postcode: '0800',
  northAngle: 0,
  lotBoundary: [
    [0, 0],
    [20, 0],
    [20, 15],
    [0, 15],
  ],
  structures: [
    {
      id: STRUCTURE_ID,
      name: 'Shed',
      type: 'shed',
      polygon: [
        [10, 10],
        [14, 10],
        [14, 13],
        [10, 13],
      ],
    },
  ],
  beds: [],
  plantPlacements: [],
};

let dir: string;
let client: Client;
let mcpServer: ReturnType<typeof createServer>;

beforeAll(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'hg-shapes-'));
  await writeFile(path.join(dir, `${SEED_ID}.json`), JSON.stringify(seed, null, 2));
  await writeFile(path.join(dir, `${CORRUPT_ID}.json`), '{ not json');
  const store = new DesignStore(dir);
  await store.init();
  mcpServer = createServer(store, loadCatalogue());
  const [ct, st] = InMemoryTransport.createLinkedPair();
  client = new Client({ name: 'test', version: '0.0.0' });
  await Promise.all([mcpServer.connect(st), client.connect(ct)]);
});

afterAll(async () => {
  await client?.close();
  await mcpServer?.close();
  await rm(dir, { recursive: true, force: true });
});

async function snapshot(): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const f of (await readdir(dir)).sort()) out[f] = await readFile(path.join(dir, f), 'utf8');
  return out;
}

const designIdArb = fc.oneof(
  fc.constantFrom(SEED_ID, CORRUPT_ID, MISSING_ID),
  fc.uuid(),
  fc.string(),
  fc.constantFrom('', '   ', '../x', 'a/b'),
  fc.constantFrom(undefined, null, 5, {}),
);
const nameArb = fc.oneof(
  fc.constantFrom('Herb', 'Rose', 'Veg', ''),
  fc.string({ maxLength: 120 }),
  fc.constantFrom(undefined, 7),
);
const pointArb = fc.oneof(
  fc.tuple(fc.integer({ min: -5, max: 25 }), fc.integer({ min: -5, max: 20 })),
  fc.constantFrom<unknown>([NaN, 1], ['a', 1], [1], null),
);
const rectArb = fc
  .tuple(
    fc.integer({ min: -3, max: 22 }),
    fc.integer({ min: -3, max: 17 }),
    fc.integer({ min: 1, max: 8 }),
    fc.integer({ min: 1, max: 8 }),
  )
  .map(([x, y, w, h]) => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
  ]);
const polygonArb = fc.oneof(
  { weight: 4, arbitrary: rectArb },
  fc.array(pointArb, { maxLength: 5 }),
  fc.constantFrom<unknown>(undefined, 'x', 3),
);
const surfaceArb = fc.oneof(
  fc.constantFrom('mulch', 'gravel', 'lawn', 'sand'),
  fc.constantFrom<unknown>(undefined, 1),
);
const itemIdArb = fc.oneof(
  fc.constantFrom(STRUCTURE_ID, MISSING_ID, '', '  '),
  fc.string(),
  fc.constantFrom<unknown>(undefined, 1),
);

const callArb = fc.oneof(
  fc.record({ name: fc.constant('get_design'), args: fc.record({ design_id: designIdArb }) }),
  fc.record({
    name: fc.constant('create_design'),
    args: fc.record(
      {
        name: nameArb,
        postcode: fc.oneof(fc.constantFrom('0800', '2000'), fc.string({ maxLength: 6 }), fc.constant(12)),
        lot_boundary: polygonArb,
      },
      { requiredKeys: [] },
    ),
  }),
  fc.record({
    name: fc.constant('add_bed'),
    args: fc.record(
      { design_id: designIdArb, name: nameArb, polygon: polygonArb, surface: surfaceArb },
      { requiredKeys: [] },
    ),
  }),
  fc.record({
    name: fc.constant('remove_item'),
    args: fc.record({ design_id: designIdArb, item_id: itemIdArb }, { requiredKeys: [] }),
  }),
  fc.record({ name: fc.constant('list_designs'), args: fc.dictionary(fc.string(), fc.anything()) }),
);

describe('server tool response shapes', () => {
  it(
    // Feature: hallowed-grounds-mcp-server, Property 16: Every tool response is an Error_Result or a Success_Result
    // **Validates: Requirements 8.2, 8.4, 8.5, 8.6, 8.7, 8.8, 10.9**
    'Feature: hallowed-grounds-mcp-server, Property 16: Every tool response is an Error_Result or a Success_Result',
    async () => {
      await fc.assert(
        fc.asyncProperty(callArb, async ({ name, args }) => {
          const before = await snapshot();
          const res = (await client.callTool({ name, arguments: args as Record<string, unknown> })) as {
            isError?: boolean;
            content?: Array<{ type: string; text?: string }>;
            structuredContent?: unknown;
          };
          const after = await snapshot();

          expect(Array.isArray(res.content)).toBe(true);
          expect(res.content).toHaveLength(1);
          const block = res.content![0];
          expect(block.type).toBe('text');
          expect(typeof block.text).toBe('string');
          expect(block.text!.length).toBeGreaterThan(0);

          if (res.isError === true) {
            // Error_Result: text message only, stored designs unchanged.
            expect(res.structuredContent).toBeUndefined();
            expect(after).toEqual(before);
          } else {
            // Success_Result: JSON text equals structuredContent.
            expect(res.isError === undefined || res.isError === false).toBe(true);
            expect(res.structuredContent).toBeDefined();
            expect(JSON.parse(block.text!)).toEqual(res.structuredContent);
          }
        }),
        { numRuns: 100 },
      );
    },
    120_000,
  );
});
